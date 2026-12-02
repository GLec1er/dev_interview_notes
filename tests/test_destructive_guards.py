"""Category deletion and --delete-legacy must not destroy data silently (T0.8)."""

import contextlib
import io

from sqlalchemy import func, select

from tests.db_support import ApiTestCase, requires_db

PASSWORD = "Passw0rd!x"


@requires_db
class CategoryDeleteTests(ApiTestCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        from app.core.auth import SecurityUtils
        from app.db.models.auth import User, UserRole
        from app.db.models.question import Category, Question
        from app.db.models.question_utils import QuestionCompletion

        hashed = await SecurityUtils.aget_password_hash(PASSWORD)
        async with self.session_factory() as s:
            admin = User(
                first_name="Ad",
                last_name="Min",
                email="admin@x.com",
                password=hashed,
                is_admin=True,
                role=UserRole.ADMIN,
            )
            cat = Category(name="Python", slug="python", is_active=True)
            s.add_all([admin, cat])
            await s.flush()
            q = Question(
                title="Draft",
                slug="draft",
                content=[],
                difficulty="easy",
                is_published=False,
                category_id=cat.id,
            )
            s.add(q)
            await s.flush()
            s.add(QuestionCompletion(user_id=admin.id, question_id=q.id))
            await s.commit()
            self.cat_id, self.q_id = cat.id, q.id
        r = await self.client.post(
            "/api/v1/auth/login", json={"email": "admin@x.com", "password": PASSWORD}
        )
        self.assertEqual(r.status_code, 200, r.text)

    async def test_delete_category_with_draft_question_is_409_and_keeps_data(self):
        from app.db.models.question import Category, Question
        from app.db.models.question_utils import QuestionCompletion

        r = await self.client.delete(f"/api/v1/questions/categories/{self.cat_id}")
        self.assertEqual(r.status_code, 409, r.text)
        async with self.session_factory() as s:
            self.assertEqual(await s.scalar(select(func.count()).select_from(Category)), 1)
            self.assertEqual(await s.scalar(select(func.count()).select_from(Question)), 1)
            self.assertEqual(
                await s.scalar(select(func.count()).select_from(QuestionCompletion)), 1
            )

    async def test_delete_empty_category_works(self):
        from app.db.models.question import Category

        async with self.session_factory() as s:
            empty = Category(name="Empty", slug="empty", is_active=True)
            s.add(empty)
            await s.commit()
            empty_id = empty.id
        r = await self.client.delete(f"/api/v1/questions/categories/{empty_id}")
        self.assertEqual(r.status_code, 204, r.text)


@requires_db
class DeleteLegacyTests(ApiTestCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        from app.db.models.auth import User
        from app.db.models.question import Category, Question
        from app.db.models.question_utils import QuestionCompletion

        async with self.session_factory() as s:
            user = User(first_name="Us", last_name="Er", email="u@x.com", password="h")
            cat = Category(name="Python", slug="python", is_active=True)
            s.add_all([user, cat])
            await s.flush()
            self.legacy = Question(
                title="Old",
                slug="old-global",
                content=[],
                difficulty="easy",
                is_published=True,
                category_id=cat.id,
                source="content",
            )
            self.personal = Question(
                title="Mine",
                slug="mine",
                content=[],
                difficulty="easy",
                is_published=True,
                category_id=cat.id,
                created_by=user.id,
            )
            s.add_all([self.legacy, self.personal])
            await s.flush()
            s.add(QuestionCompletion(user_id=user.id, question_id=self.legacy.id))
            await s.commit()

    @staticmethod
    def real_content():
        from app.content.loader import Block, CategoryEntry, Content, QuestionEntry

        return Content(
            categories=[CategoryEntry(slug="python", name="Python", description="d")],
            questions=[
                QuestionEntry(
                    slug="keep-me",
                    title="Keep this question",
                    category="python",
                    difficulty="easy",
                    question=[Block(p="q")],
                    answer=[Block(p="a"), Block(p="b")],
                )
            ],
        )

    async def run_import(self, content=None, **kwargs):
        from app.content.importer import apply_content

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            await apply_content(content or self.real_content(), **kwargs)
        return out.getvalue()

    async def slugs(self):
        from app.db.models.question import Question

        async with self.session_factory() as s:
            return sorted((await s.scalars(select(Question.slug))).all())

    async def test_dry_run_lists_slugs_and_counts_and_changes_nothing(self):
        out = await self.run_import(dry_run=True, delete_legacy=True)
        self.assertIn("old-global", out)
        self.assertIn("completions: 1", out)
        self.assertNotIn("mine", out.replace("--delete-legacy", ""))
        self.assertEqual(await self.slugs(), ["mine", "old-global"])

    async def test_declined_confirmation_aborts_and_keeps_data(self):
        from app.content.importer import LegacyDeleteAborted

        with self.assertRaises(LegacyDeleteAborted):
            await self.run_import(delete_legacy=True, confirm=lambda _prompt: False)
        self.assertEqual(await self.slugs(), ["mine", "old-global"])

    async def test_confirmed_deletes_only_global_questions(self):
        await self.run_import(delete_legacy=True, confirm=lambda _prompt: True)
        self.assertEqual(await self.slugs(), ["keep-me", "mine"])

    async def test_empty_content_refuses_delete_legacy(self):
        from app.content.loader import Content

        with self.assertRaises(ValueError):
            await self.run_import(content=Content(), delete_legacy=True, confirm=None)
        self.assertEqual(await self.slugs(), ["mine", "old-global"])

    async def test_confirmation_asked_before_any_write(self):
        from types import SimpleNamespace

        from app.content import importer

        content = SimpleNamespace(
            questions=[SimpleNamespace(slug="keep")], categories=[], companies=[], roadmaps=[]
        )
        calls = []
        original = importer._apply

        async def spy(*a, **k):
            calls.append("apply")
            return await original(*a, **k)

        importer._apply = spy
        try:
            with (
                contextlib.redirect_stdout(io.StringIO()),
                self.assertRaises(importer.LegacyDeleteAborted),
            ):
                await importer.apply_content(content, delete_legacy=True, confirm=lambda _p: False)
        finally:
            importer._apply = original
        self.assertEqual(calls, [])  # declined before the write transaction was opened
        self.assertEqual(await self.slugs(), ["mine", "old-global"])
