"""Drafts, unpublished answers and inactive entities must be hidden from non-admins (T0.7)."""

from tests.db_support import ApiTestCase, requires_db

PASSWORD = "Passw0rd!x"
SENSITIVE_KEYS = {"password", "failed_login_attempts", "locked_until", "user", "token_version"}


def walk_keys(node):
    if isinstance(node, dict):
        for k, v in node.items():
            yield k
            yield from walk_keys(v)
    elif isinstance(node, list):
        for v in node:
            yield from walk_keys(v)


@requires_db
class VisibilityTests(ApiTestCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        from app.core.auth import SecurityUtils
        from app.db.models.auth import User, UserRole
        from app.db.models.question import (
            Answer,
            Category,
            Company,
            Question,
            QuestionCompany,
        )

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
            user = User(first_name="Us", last_name="Er", email="user@x.com", password=hashed)
            cat = Category(name="Python", slug="python", is_active=True)
            company = Company(name="Acme", slug="acme", is_active=True)
            s.add_all([admin, user, cat, company])
            await s.flush()
            self.published = Question(
                title="Pub",
                slug="pub",
                content=[],
                difficulty="easy",
                is_published=True,
                category_id=cat.id,
            )
            self.draft = Question(
                title="Draft",
                slug="draft",
                content=[],
                difficulty="easy",
                is_published=False,
                category_id=cat.id,
            )
            s.add_all([self.published, self.draft])
            await s.flush()
            s.add_all(
                [
                    QuestionCompany(question_id=self.published.id, company_id=company.id),
                    QuestionCompany(question_id=self.draft.id, company_id=company.id),
                ]
            )
            self.pub_answer = Answer(question_id=self.published.id, content=[], is_published=True)
            self.hidden_answer = Answer(
                question_id=self.published.id, content=[], is_published=False
            )
            self.draft_answer = Answer(question_id=self.draft.id, content=[], is_published=True)
            s.add_all([self.pub_answer, self.hidden_answer, self.draft_answer])
            await s.commit()
            self.company_id = company.id
            self.published_id, self.draft_id = self.published.id, self.draft.id
            self.pub_answer_id, self.hidden_answer_id = self.pub_answer.id, self.hidden_answer.id
            self.draft_answer_id = self.draft_answer.id

    async def login(self, email):
        r = await self.client.post(
            "/api/v1/auth/login", json={"email": email, "password": PASSWORD}
        )
        self.assertEqual(r.status_code, 200, r.text)

    async def test_company_questions_has_no_sensitive_keys_and_no_unpublished(self):
        await self.login("user@x.com")
        r = await self.client.get(f"/api/v1/companies/{self.company_id}/questions")
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertFalse(SENSITIVE_KEYS & set(walk_keys(body)))
        self.assertEqual([q["slug"] for q in body["items"]], ["pub"])
        # списки лёгкие: ни ответов, ни блоков вопроса (карточка вопроса отдаёт их отдельно)
        self.assertNotIn("answers", body["items"][0])
        self.assertNotIn("content", body["items"][0])

    async def test_non_admin_cannot_request_drafts_via_query(self):
        await self.login("user@x.com")
        r = await self.client.get("/api/v1/questions/", params={"is_published": "false"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(all(q["is_published"] for q in r.json()["items"]))
        self.assertEqual(r.json()["total"], 1)

    async def test_admin_can_filter_drafts(self):
        await self.login("admin@x.com")
        r = await self.client.get("/api/v1/questions/", params={"is_published": "false"})
        self.assertEqual([q["slug"] for q in r.json()["items"]], ["draft"])

    async def test_draft_question_and_its_answers_are_404_for_user(self):
        await self.login("user@x.com")
        self.assertEqual(
            (await self.client.get(f"/api/v1/questions/{self.draft_id}")).status_code, 404
        )
        r = await self.client.get(
            f"/api/v1/questions/{self.draft_id}/answers/{self.draft_answer_id}"
        )
        self.assertEqual(r.status_code, 404)
        self.assertEqual(
            (await self.client.get(f"/api/v1/questions/{self.draft_id}/answers/")).status_code, 404
        )

    async def test_unpublished_answer_hidden_from_user_but_visible_to_admin(self):
        await self.login("user@x.com")
        q = await self.client.get(f"/api/v1/questions/{self.published_id}")
        self.assertEqual(len(q.json()["answers"]), 1)
        listing = await self.client.get(
            f"/api/v1/questions/{self.published_id}/answers/", params={"is_published": "false"}
        )
        self.assertEqual([a["id"] for a in listing.json()], [str(self.pub_answer_id)])
        one = await self.client.get(
            f"/api/v1/questions/{self.published_id}/answers/{self.hidden_answer_id}"
        )
        self.assertEqual(one.status_code, 404)

        self.client.cookies.clear()
        await self.login("admin@x.com")
        q = await self.client.get(f"/api/v1/questions/{self.published_id}")
        self.assertEqual(len(q.json()["answers"]), 2)
        one = await self.client.get(
            f"/api/v1/questions/{self.published_id}/answers/{self.hidden_answer_id}"
        )
        self.assertEqual(one.status_code, 200)

    async def test_inactive_roadmap_slug_is_404_publicly(self):
        from app.db.models.question import Roadmap

        async with self.session_factory() as s:
            s.add(Roadmap(title="Hidden", slug="hidden", profession="py", is_active=False))
            s.add(Roadmap(title="Shown", slug="shown", profession="py", is_active=True))
            await s.commit()
        self.assertEqual((await self.client.get("/api/v1/roadmaps/hidden")).status_code, 404)
        self.assertEqual((await self.client.get("/api/v1/roadmaps/hidden/detail")).status_code, 404)
        self.assertEqual((await self.client.get("/api/v1/roadmaps/shown")).status_code, 200)

    async def test_include_inactive_ignored_for_non_admin(self):
        from app.db.models.question import Company

        async with self.session_factory() as s:
            s.add(Company(name="Old", slug="old", is_active=False))
            await s.commit()
        await self.login("user@x.com")
        r = await self.client.get("/api/v1/companies/", params={"include_inactive": "true"})
        self.assertEqual([c["name"] for c in r.json()["items"]], ["Acme"])


@requires_db
class FavoritesAndCompletionVisibilityTests(VisibilityTests):
    async def test_draft_cannot_be_favorited_or_completed_by_user(self):
        await self.login("user@x.com")
        r = await self.client.post(f"/api/v1/questions/{self.draft_id}/favorite")
        self.assertEqual(r.status_code, 404, r.text)
        r = await self.client.post(f"/api/v1/questions/{self.draft_id}/complete")
        self.assertEqual(r.status_code, 404, r.text)
        ok = await self.client.post(f"/api/v1/questions/{self.published_id}/favorite")
        self.assertEqual(ok.status_code, 200, ok.text)
        ok = await self.client.post(f"/api/v1/questions/{self.published_id}/complete")
        self.assertEqual(ok.status_code, 200, ok.text)

    async def test_favorites_list_hides_question_unpublished_after_favoriting(self):
        from sqlalchemy import update

        from app.db.models.question import Question

        await self.login("user@x.com")
        await self.client.post(f"/api/v1/questions/{self.published_id}/favorite")
        async with self.session_factory() as s:
            await s.execute(
                update(Question).where(Question.id == self.published_id).values(is_published=False)
            )
            await s.commit()
        r = await self.client.get("/api/v1/questions/favorites/list")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["total"], 0)

    async def test_completion_stats_count_only_published(self):
        await self.login("user@x.com")
        await self.client.post(f"/api/v1/questions/{self.published_id}/complete")
        stats = (await self.client.get("/api/v1/questions/completion/stats")).json()
        self.assertEqual(stats["total"], 1)  # draft not counted
        self.assertEqual(stats["total_completed"], 1)
