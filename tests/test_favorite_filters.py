import unittest
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from sqlalchemy.dialects import postgresql

from app.repositories.question_favorite import QuestionFavoriteRepository
from app.schemas.base import PaginationParams


class FavoriteQueryTests(unittest.IsolatedAsyncioTestCase):
    async def test_filters_and_sort_apply_before_pagination_for_same_user(self):
        session = MagicMock()
        rows = MagicMock()
        rows.all.return_value = []
        # страница за последней пуста: total берётся отдельным count-запросом
        session.execute = AsyncMock(return_value=rows)
        session.scalar = AsyncMock(return_value=1)
        user_id, category_id = uuid4(), uuid4()
        await QuestionFavoriteRepository(session).get_user_favorite_questions(
            user_id,
            PaginationParams(page_number=2, limit=1),
            q="Cache",
            category_id=category_id,
            sort_by="title",
            sort_dir="asc",
        )
        (list_query,) = (call.args[0] for call in session.execute.await_args_list)
        (count_query,) = (call.args[0] for call in session.scalar.await_args_list)
        for query in (count_query, list_query):
            sql = str(query.compile(dialect=postgresql.dialect())).lower()
            self.assertIn("question_favorites.user_id", sql)
            self.assertIn("questions.category_id", sql)
            self.assertIn("ilike", sql)
        sql = str(list_query.compile(dialect=postgresql.dialect())).lower()
        self.assertIn("order by questions.title asc", sql)
        self.assertIn("question_favorites.id", sql)
        self.assertIn(" limit ", sql)


@unittest.skipUnless(
    __import__("os").environ.get("FAVORITES_TEST_DATABASE_URL"), "requires isolated PostgreSQL"
)
class FavoritePostgresTests(unittest.IsolatedAsyncioTestCase):
    async def test_real_filters_pagination_user_scope_and_sort(self):
        import os

        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

        import app.db.models  # noqa: F401
        from app.db.models import Base, Category, Question, QuestionFavorite, User
        from app.db.models.question import DifficultyQuestionLevel

        engine = create_async_engine(os.environ["FAVORITES_TEST_DATABASE_URL"])
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with async_sessionmaker(engine, expire_on_commit=False)() as session:
            users = [
                User(first_name="A", last_name="B", email=f"{uuid4()}@example.com", password="x")
                for _ in range(2)
            ]
            categories = [Category(name=str(uuid4()), slug=str(uuid4())) for _ in range(2)]
            session.add_all(users + categories)
            await session.flush()
            questions = [
                Question(
                    title=title,
                    slug=str(uuid4()),
                    category_id=categories[cat].id,
                    difficulty=level,
                    created_by=users[0].id,
                )
                for title, cat, level in [
                    ("Alpha", 0, DifficultyQuestionLevel.HARD),
                    ("cache one", 0, DifficultyQuestionLevel.EASY),
                    ("Cache two", 1, DifficultyQuestionLevel.MEDIUM),
                    ("Cache private", 0, DifficultyQuestionLevel.EASY),
                ]
            ]
            session.add_all(questions)
            await session.flush()
            session.add_all(
                [
                    QuestionFavorite(user_id=users[0 if i < 3 else 1].id, question_id=q.id)
                    for i, q in enumerate(questions)
                ]
            )
            await session.flush()
            repo = QuestionFavoriteRepository(session)
            items, total = await repo.get_user_favorite_questions(
                users[0].id,
                PaginationParams(limit=1, page_number=1),
                q="CACHE",
                category_id=categories[0].id,
            )
            self.assertEqual(total, 1)
            self.assertEqual(items[0].question_title, "cache one")
            items, total = await repo.get_user_favorite_questions(
                users[0].id,
                PaginationParams(limit=1, page_number=2),
                sort_by="title",
                sort_dir="asc",
            )
            self.assertEqual(total, 3)
            self.assertEqual(items[0].question_title, "Cache two")
            items, total = await repo.get_user_favorite_questions(
                users[0].id, sort_by="difficulty", sort_dir="asc"
            )
            self.assertEqual(
                [x.question_difficulty for x in items],
                [
                    DifficultyQuestionLevel.EASY,
                    DifficultyQuestionLevel.MEDIUM,
                    DifficultyQuestionLevel.HARD,
                ],
            )
            await session.rollback()
        await engine.dispose()

    async def test_search_treats_wildcards_and_escape_as_literal_substrings(self):
        import os

        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

        import app.db.models  # noqa: F401
        from app.db.models import Category, Question, QuestionFavorite, User
        from app.db.models.question import DifficultyQuestionLevel

        engine = create_async_engine(os.environ["FAVORITES_TEST_DATABASE_URL"])
        async with async_sessionmaker(engine, expire_on_commit=False)() as session:
            user = User(first_name="A", last_name="B", email=f"{uuid4()}@example.com", password="x")
            category = Category(name=str(uuid4()), slug=str(uuid4()))
            session.add_all([user, category])
            await session.flush()
            titles = ["Rate 100% Done", "snake_case", "path/a", "ordinary text"]
            questions = [
                Question(
                    title=title,
                    slug=str(uuid4()),
                    category_id=category.id,
                    difficulty=DifficultyQuestionLevel.EASY,
                    created_by=user.id,
                )
                for title in titles
            ]
            session.add_all(questions)
            await session.flush()
            session.add_all(
                [
                    QuestionFavorite(user_id=user.id, question_id=question.id)
                    for question in questions
                ]
            )
            await session.flush()
            repo = QuestionFavoriteRepository(session)
            for query, expected in [
                ("%", titles[0]),
                ("_", titles[1]),
                ("/", titles[2]),
                ("100% dONE", titles[0]),
            ]:
                with self.subTest(query=query):
                    items, total = await repo.get_user_favorite_questions(
                        user.id, PaginationParams(limit=10), q=query
                    )
                    self.assertEqual(total, 1)
                    self.assertEqual([item.question_title for item in items], [expected])
            await session.rollback()
        await engine.dispose()

    async def test_question_order_is_stable_across_page_sizes(self):
        import os

        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

        import app.db.models  # noqa: F401
        from app.db.models import Category, Question, User
        from app.db.models.question import DifficultyQuestionLevel
        from app.repositories.question import QuestionRepository
        from app.schemas.question import QuestionFilterParams, QuestionSortParams

        engine = create_async_engine(os.environ["FAVORITES_TEST_DATABASE_URL"])
        async with async_sessionmaker(engine, expire_on_commit=False)() as session:
            user = User(first_name="A", last_name="B", email=f"{uuid4()}@example.com", password="x")
            category = Category(name=str(uuid4()), slug=str(uuid4()))
            session.add_all([user, category])
            await session.flush()
            session.add_all(
                [
                    Question(
                        title=f"Test {i}",
                        slug=str(uuid4()),
                        category_id=category.id,
                        difficulty=DifficultyQuestionLevel.EASY,
                        created_by=user.id,
                    )
                    for i in range(50)
                ]
            )
            await session.flush()
            repo = QuestionRepository(session)
            filters = QuestionFilterParams(category_id=category.id)
            small, _ = await repo.get_questions_list(
                user, filters, QuestionSortParams(), PaginationParams(limit=10)
            )
            large, _ = await repo.get_questions_list(
                user, filters, QuestionSortParams(), PaginationParams(limit=1000)
            )
            self.assertEqual([q.id for q in small], [q.id for q in large[:10]])
            await session.rollback()
        await engine.dispose()


@unittest.skipUnless(
    __import__("os").environ.get("FAVORITES_TEST_HTTP_URL")
    and __import__("os").environ.get("FAVORITES_TEST_DATABASE_URL"),
    "requires isolated API and PostgreSQL",
)
class FavoriteHttpTests(unittest.IsolatedAsyncioTestCase):
    async def test_http_search_category_scope_and_legacy_request(self):
        import json
        import os
        from urllib.parse import urlencode
        from urllib.request import Request, urlopen

        from sqlalchemy import delete
        from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

        import app.db.models  # noqa: F401
        from app.core.auth import SecurityUtils
        from app.db.models import Category, Question, QuestionFavorite, User
        from app.db.models.question import DifficultyQuestionLevel

        engine = create_async_engine(os.environ["FAVORITES_TEST_DATABASE_URL"])
        async with async_sessionmaker(engine, expire_on_commit=False)() as session:
            users = [
                User(
                    first_name="Test",
                    last_name="User",
                    email=f"{uuid4()}@example.com",
                    password="x",
                )
                for _ in range(2)
            ]
            categories = [Category(name=str(uuid4()), slug=str(uuid4())) for _ in range(2)]
            session.add_all(users + categories)
            await session.flush()
            questions = [
                Question(
                    title=("Unique needle" if i == 11 else f"Other {i}"),
                    slug=str(uuid4()),
                    category_id=categories[0 if i < 12 else 1].id,
                    difficulty=DifficultyQuestionLevel.EASY,
                    created_by=users[0].id,
                )
                for i in range(13)
            ]
            session.add_all(questions)
            await session.flush()
            session.add_all(
                [QuestionFavorite(user_id=users[0].id, question_id=q.id) for q in questions[:12]]
            )
            session.add(QuestionFavorite(user_id=users[1].id, question_id=questions[12].id))
            await session.commit()
            user_ids = [u.id for u in users]
            category_ids = [c.id for c in categories]
            question_ids = [q.id for q in questions]
            token = SecurityUtils.create_access_token({"sub": str(user_ids[0])})

            def get(params):
                url = (
                    os.environ["FAVORITES_TEST_HTTP_URL"].rstrip("/")
                    + "/questions/favorites/list?"
                    + urlencode(params)
                )
                with urlopen(
                    Request(url, headers={"Authorization": f"Bearer {token}"})
                ) as response:
                    return json.load(response)

            try:
                legacy = get({"page_number": 1, "limit": 10})
                self.assertEqual(legacy["total"], 12)
                self.assertEqual(len(legacy["items"]), 10)
                second_page = get(
                    {"page_number": 2, "limit": 10, "sort_by": "title", "sort_dir": "asc"}
                )
                self.assertIn(
                    str(question_ids[11]), [item["question_id"] for item in second_page["items"]]
                )
                filtered = get({"q": "NEEDLE", "category_id": str(category_ids[0]), "limit": 1})
                self.assertEqual(filtered["total"], 1)
                self.assertEqual(filtered["items"][0]["question_id"], str(question_ids[11]))
                self.assertEqual(filtered["items"][0]["question_category_id"], str(category_ids[0]))
                self.assertEqual(
                    get({"q": "needle", "category_id": str(category_ids[1])})["total"], 0
                )
            finally:
                await session.execute(
                    delete(QuestionFavorite).where(QuestionFavorite.user_id.in_(user_ids))
                )
                await session.execute(delete(Question).where(Question.id.in_(question_ids)))
                await session.execute(delete(Category).where(Category.id.in_(category_ids)))
                await session.execute(delete(User).where(User.id.in_(user_ids)))
                await session.commit()
        await engine.dispose()
