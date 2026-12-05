"""RBAC-матрица: каждый роут × {anon, user, admin} (T1.2).

Новый роут без записи в MATRIX роняет ``test_every_route_is_in_matrix``.
Статусы получены запросом с пустым JSON и случайными UUID в путях, поэтому важна
не бизнес-логика, а граница доступа: 401 — не аутентифицирован, 403 — нет роли,
остальное — доступ разрешён (дальше работает валидация/поиск).
"""

import re
import uuid

import pytest

from tests.helpers import iter_api_routes

# (метод, шаблон пути) -> (anon, user, admin)
MATRIX = {
    ("GET", "/api/v1/home/"): (200, 200, 200),
    ("POST", "/api/v1/questions/"): (401, 403, 422),
    ("GET", "/api/v1/questions/"): (401, 200, 200),
    ("GET", "/api/v1/questions/by-slug/{slug}"): (401, 404, 404),
    ("GET", "/api/v1/questions/{question_id}"): (401, 404, 404),
    ("PUT", "/api/v1/questions/{question_id}"): (401, 403, 422),
    ("DELETE", "/api/v1/questions/{question_id}"): (401, 403, 404),
    ("POST", "/api/v1/questions/{question_id}/answers/"): (401, 403, 422),
    ("GET", "/api/v1/questions/{question_id}/answers/"): (401, 404, 404),
    ("GET", "/api/v1/questions/{question_id}/answers/{answer_id}"): (401, 404, 404),
    ("PUT", "/api/v1/questions/{question_id}/answers/{answer_id}"): (401, 403, 404),
    ("DELETE", "/api/v1/questions/{question_id}/answers/{answer_id}"): (401, 403, 404),
    ("POST", "/api/v1/questions/categories/"): (401, 403, 422),
    ("GET", "/api/v1/questions/categories/"): (401, 200, 200),
    ("GET", "/api/v1/questions/categories/{category_id}"): (401, 404, 404),
    ("PUT", "/api/v1/questions/categories/{category_id}"): (401, 403, 404),
    ("DELETE", "/api/v1/questions/categories/{category_id}"): (401, 403, 404),
    ("POST", "/api/v1/companies/"): (401, 403, 422),
    ("GET", "/api/v1/companies/"): (401, 200, 200),
    ("GET", "/api/v1/companies/with-questions"): (401, 200, 200),
    ("GET", "/api/v1/companies/{company_id}"): (401, 404, 404),
    ("PATCH", "/api/v1/companies/{company_id}"): (401, 403, 404),
    ("DELETE", "/api/v1/companies/{company_id}"): (401, 403, 404),
    ("GET", "/api/v1/companies/{company_id}/questions"): (401, 404, 404),
    ("POST", "/api/v1/questions/{question_id}/complete"): (401, 404, 404),
    ("DELETE", "/api/v1/questions/{question_id}/complete"): (401, 404, 404),
    ("GET", "/api/v1/questions/{question_id}/is-completed"): (401, 200, 200),
    ("PUT", "/api/v1/questions/{question_id}/mastery"): (401, 422, 422),
    ("GET", "/api/v1/questions/completion/stats"): (401, 200, 200),
    ("GET", "/api/v1/questions/completion/stats-by-category"): (401, 200, 200),
    ("POST", "/api/v1/questions/{question_id}/favorite"): (401, 404, 404),
    ("DELETE", "/api/v1/questions/{question_id}/favorite"): (401, 404, 404),
    ("GET", "/api/v1/questions/{question_id}/is-favorited"): (401, 200, 200),
    ("GET", "/api/v1/questions/favorites/list"): (401, 200, 200),
    ("GET", "/api/v1/me/progress"): (401, 200, 200),
    ("PUT", "/api/v1/me/roadmap-links"): (401, 422, 422),
    ("GET", "/api/v1/me/ai-review/status"): (401, 200, 200),
    ("GET", "/api/v1/me/notes"): (401, 200, 200),
    ("PUT", "/api/v1/questions/{question_id}/note"): (401, 422, 422),
    ("GET", "/api/v1/questions/{question_id}/history"): (401, 404, 404),
    ("GET", "/api/v1/me/streak"): (401, 200, 200),
    ("GET", "/api/v1/me/activity"): (401, 200, 200),
    ("PUT", "/api/v1/me/daily-goal"): (401, 422, 422),
    ("GET", "/api/v1/me/sd-progress"): (401, 200, 200),
    ("GET", "/api/v1/me/sd-progress/{chapter}"): (401, 422, 422),
    ("PUT", "/api/v1/me/sd-progress/{chapter}"): (401, 422, 422),
    ("POST", "/api/v1/questions/{question_id}/ai-review"): (401, 422, 422),
    ("POST", "/api/v1/ai-reviews/{review_id}/follow-up"): (401, 422, 422),
    ("GET", "/api/v1/companies/{company_id}/mock-interviews/preview"): (401, 422, 422),
    ("POST", "/api/v1/companies/{company_id}/mock-interviews"): (401, 422, 422),
    ("GET", "/api/v1/companies/{company_id}/mock-interviews"): (401, 200, 200),
    ("GET", "/api/v1/mock-interviews/{interview_id}"): (401, 404, 404),
    ("PUT", "/api/v1/mock-interviews/{interview_id}/questions/{question_id}"): (401, 404, 404),
    ("POST", "/api/v1/mock-interviews/{interview_id}/extend"): (401, 404, 404),
    ("POST", "/api/v1/mock-interviews/{interview_id}/finish"): (401, 404, 404),
    ("GET", "/api/v1/mock-interviews/{interview_id}/report"): (401, 404, 404),
    ("GET", "/api/v1/admin/ai-settings"): (401, 403, 200),
    ("PUT", "/api/v1/admin/ai-settings"): (401, 403, 200),
    ("POST", "/api/v1/admin/ai-settings/test"): (401, 403, 200),
    ("GET", "/api/v1/admin/overview"): (401, 403, 200),
    ("GET", "/api/v1/admin/activity"): (401, 403, 200),
    ("GET", "/api/v1/admin/security-events"): (401, 403, 200),
    ("POST", "/api/v1/admin/security-events/review"): (401, 403, 200),
    ("GET", "/api/v1/admin/audit-log"): (401, 403, 200),
    ("GET", "/api/v1/admin/audit-log/entities"): (401, 403, 200),
    ("GET", "/api/v1/admin/feedback"): (401, 403, 200),
    ("POST", "/api/v1/admin/feedback/{feedback_id}/read"): (401, 403, 404),
    ("GET", "/api/v1/admin/users/{user_id}"): (401, 403, 404),
    ("POST", "/api/v1/admin/users/{user_id}/revoke-sessions"): (401, 403, 404),
    ("POST", "/api/v1/admin/users/{user_id}/unlock"): (401, 403, 404),
    ("DELETE", "/api/v1/admin/users/{user_id}/mfa"): (401, 403, 404),
    ("GET", "/api/v1/auth/mfa"): (401, 200, 200),
    ("POST", "/api/v1/auth/mfa/setup"): (401, 200, 200),
    ("POST", "/api/v1/auth/mfa/enable"): (401, 422, 422),
    ("POST", "/api/v1/auth/mfa/disable"): (401, 422, 422),
    ("GET", "/api/v1/me/access"): (401, 200, 200),
    ("GET", "/api/v1/billing/plans"): (401, 200, 200),
    ("POST", "/api/v1/billing/checkout"): (401, 422, 422),
    ("GET", "/api/v1/billing/payments"): (401, 200, 200),
    ("GET", "/api/v1/billing/payments/{payment_id}"): (401, 404, 404),
    ("POST", "/api/v1/billing/payments/{payment_id}/mock-complete"): (401, 422, 422),
    ("POST", "/api/v1/billing/subscription/cancel"): (401, 404, 404),
    ("POST", "/api/v1/billing/subscription/resume"): (401, 404, 404),
    ("GET", "/api/v1/admin/billing/subscriptions"): (401, 403, 200),
    ("POST", "/api/v1/admin/billing/subscriptions"): (401, 403, 422),
    ("POST", "/api/v1/admin/billing/subscriptions/{subscription_id}/revoke"): (401, 403, 404),
    ("GET", "/api/v1/admin/billing/payments"): (401, 403, 200),
    ("GET", "/api/v1/admin/billing/plans"): (401, 403, 200),
    ("PATCH", "/api/v1/admin/billing/plans/{plan_code}"): (401, 403, 404),
    ("GET", "/api/v1/admin/feature-access"): (401, 403, 200),
    ("PUT", "/api/v1/admin/feature-access"): (401, 403, 422),
    # Вакансии: пока режим «только админ», пользователь получает 404 (раздел скрыт)
    ("GET", "/api/v1/jobs"): (401, 404, 200),
    ("GET", "/api/v1/jobs/meta"): (401, 404, 200),
    ("GET", "/api/v1/jobs/postings/{posting_id}"): (401, 404, 404),
    ("POST", "/api/v1/jobs/postings/{posting_id}/hide"): (401, 404, 404),
    ("DELETE", "/api/v1/jobs/postings/{posting_id}/hide"): (401, 404, 204),
    ("GET", "/api/v1/jobs/postings/{posting_id}/prepare"): (401, 404, 404),
    ("POST", "/api/v1/jobs/postings/{posting_id}/letter-ai"): (401, 404, 404),
    ("POST", "/api/v1/jobs/resumes/import"): (401, 404, 422),
    ("GET", "/api/v1/jobs/resumes"): (401, 404, 200),
    ("POST", "/api/v1/jobs/resumes"): (401, 404, 422),
    ("PATCH", "/api/v1/jobs/resumes/{resume_id}"): (401, 404, 404),
    ("DELETE", "/api/v1/jobs/resumes/{resume_id}"): (401, 404, 404),
    ("GET", "/api/v1/jobs/applications"): (401, 404, 200),
    ("POST", "/api/v1/jobs/applications"): (401, 404, 400),
    ("PATCH", "/api/v1/jobs/applications/{application_id}"): (401, 404, 404),
    ("DELETE", "/api/v1/jobs/applications/{application_id}"): (401, 404, 404),
    ("GET", "/api/v1/jobs/queue"): (401, 404, 200),
    ("POST", "/api/v1/jobs/queue/fill"): (401, 404, 200),
    ("GET", "/api/v1/jobs/funnel"): (401, 404, 200),
    ("GET", "/api/v1/jobs/searches"): (401, 404, 200),
    ("POST", "/api/v1/jobs/searches"): (401, 404, 422),
    ("DELETE", "/api/v1/jobs/searches/{search_id}"): (401, 404, 404),
    ("GET", "/api/v1/jobs/preferences"): (401, 404, 200),
    ("PUT", "/api/v1/jobs/preferences"): (401, 404, 422),
    ("GET", "/api/v1/admin/jobs"): (401, 403, 200),
    ("GET", "/api/v1/admin/jobs/sources"): (401, 403, 200),
    ("POST", "/api/v1/admin/jobs/sources"): (401, 403, 422),
    ("PATCH", "/api/v1/admin/jobs/sources/{source_id}"): (401, 403, 422),
    ("POST", "/api/v1/admin/jobs/runs"): (401, 403, 201),
    ("GET", "/api/v1/admin/jobs/runs/{run_id}"): (401, 403, 404),
    ("GET", "/api/v1/roadmaps/"): (200, 200, 200),
    ("GET", "/api/v1/roadmaps/professions"): (200, 200, 200),
    ("GET", "/api/v1/roadmaps/profession/{profession}"): (200, 200, 200),
    ("GET", "/api/v1/roadmaps/{roadmap_slug}"): (404, 404, 404),
    ("GET", "/api/v1/roadmaps/{roadmap_slug}/detail"): (404, 404, 404),
    ("POST", "/api/v1/roadmaps/"): (401, 403, 422),
    ("PUT", "/api/v1/roadmaps/{roadmap_id}"): (401, 403, 404),
    ("DELETE", "/api/v1/roadmaps/{roadmap_id}"): (401, 403, 404),
    ("POST", "/api/v1/roadmaps/{roadmap_id}/items"): (401, 403, 422),
    ("PUT", "/api/v1/roadmaps/items/{item_id}"): (401, 403, 404),
    ("DELETE", "/api/v1/roadmaps/items/{item_id}"): (401, 403, 404),
    ("POST", "/api/v1/auth/register"): (422, 422, 422),
    ("POST", "/api/v1/auth/login"): (422, 422, 422),
    ("POST", "/api/v1/auth/refresh"): (400, 200, 200),
    ("POST", "/api/v1/auth/logout"): (401, 200, 200),
    ("GET", "/api/v1/auth/me"): (401, 200, 200),
    ("PUT", "/api/v1/auth/me"): (401, 400, 400),
    ("PUT", "/api/v1/auth/me/avatar"): (401, 422, 422),
    ("DELETE", "/api/v1/auth/me/avatar"): (401, 200, 200),
    ("POST", "/api/v1/auth/forgot-password"): (422, 422, 422),
    ("POST", "/api/v1/auth/reset-password"): (422, 422, 422),
    ("GET", "/api/v1/users/"): (401, 403, 200),
    ("GET", "/api/v1/users/{user_id}"): (401, 403, 404),
    ("GET", "/api/v1/users/{user_id}/avatar"): (401, 403, 404),
    ("PUT", "/api/v1/users/{user_id}"): (401, 403, 422),
    ("PATCH", "/api/v1/users/{user_id}"): (401, 403, 400),
    ("DELETE", "/api/v1/users/{user_id}"): (401, 403, 404),
    ("POST", "/api/v1/users/feedback"): (401, 422, 422),
}


def api_routes(app=None):
    for r in iter_api_routes():
        if r.path.startswith("/api/v1"):
            for m in sorted(r.methods - {"HEAD", "OPTIONS"}):
                yield m, r.path


def test_every_route_is_in_matrix(app):
    actual = set(api_routes(app))
    assert actual - set(MATRIX) == set(), "новый роут без записи в RBAC-матрице"
    assert set(MATRIX) - actual == set(), "в матрице остался удалённый роут"


def concrete(path: str) -> str:
    return re.sub(r"\{[^}]+\}", lambda _: str(uuid.uuid4()), path)


async def hit(c, method, path):
    body = {} if method in ("POST", "PUT", "PATCH") else None
    return (await c.request(method, concrete(path), json=body)).status_code


@pytest.mark.parametrize("key", sorted(MATRIX))
async def test_access_matrix(key, client, user_client, admin_client):
    method, path = key
    expected = MATRIX[key]
    # logout последним для клиента: он очищает куки
    got = (
        await hit(client, method, path),
        await hit(user_client, method, path),
        await hit(admin_client, method, path),
    )
    assert 500 not in got
    assert got == expected
