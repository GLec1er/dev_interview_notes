"""T2.11 lite: экранирование HTML в письмах, лимиты длины, 202 при недоступном SMTP."""

from email import message_from_string

import pytest
from sqlalchemy import select

from app.db.models.auth import Feedback
from app.services.email import EmailService
from app.services.feedback import FeedbackService

XSS = '<script>alert("x")</script><img src=x onerror=alert(1)>'


def html_of(msg) -> str:
    """HTML-часть письма в читаемом виде (учитывает base64/quoted-printable)."""
    raw = msg.as_string()
    parsed = message_from_string(raw)
    part = next(p for p in parsed.walk() if p.get_content_type() == "text/html")
    return part.get_payload(decode=True).decode("utf-8")


def test_password_reset_email_escapes_first_name_and_url():
    msg = EmailService().build_password_reset_message(
        "u@example.com", XSS, 'https://x.test/reset?token=a"b<c'
    )
    html = html_of(msg)
    assert "<script>" not in html
    assert "&lt;script&gt;" in html
    assert "<img src=x" not in html
    assert 'token=a"b' not in html and "a&quot;b&lt;c" in html


def test_feedback_email_escapes_every_user_field():
    msg = FeedbackService.build_message(
        sender="InterviewBox <no-reply@example.com>",
        recipient="owner@example.com",
        name=XSS,
        email='a"><b>@example.com',
        subject=XSS,
        message=XSS,
        feedback_type="bug",
    )
    html = html_of(msg)
    assert "<script>" not in html
    assert "<img" not in html
    assert "<b>@example.com" not in html
    assert html.count("&lt;script&gt;") == 3  # имя, тема, сообщение


def test_feedback_headers_cannot_be_injected():
    msg = FeedbackService.build_message(
        sender="s@example.com",
        recipient="owner@example.com",
        name="n",
        email="a@example.com\r\nBcc: evil@example.com",
        subject="hello\r\nBcc: evil@example.com",
        message="m",
        feedback_type="general",
    )
    assert "\n" not in msg["Subject"] and "\r" not in msg["Subject"]
    assert "\n" not in msg["Reply-To"]
    assert msg["Bcc"] is None


class FakeSMTP:
    sent: list = []

    def __init__(self, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def login(self, *a):
        pass

    async def send_message(self, msg):
        FakeSMTP.sent.append(msg)


class BrokenSMTP(FakeSMTP):
    async def __aenter__(self):
        raise ConnectionRefusedError("smtp down")


FORM = {"feedback_type": "bug", "subject": "Тема", "message": "Что-то сломалось"}


async def test_feedback_returns_202_and_sends_in_background(user_client, session, monkeypatch):
    FakeSMTP.sent = []
    monkeypatch.setattr("app.services.feedback.aiosmtplib.SMTP", FakeSMTP)
    r = await user_client.post("/api/v1/users/feedback", data=FORM)
    assert r.status_code == 202, r.text
    assert len(FakeSMTP.sent) == 1
    row = (await session.execute(select(Feedback))).scalar_one()
    assert (row.subject, row.feedback_type, row.user_id) == ("Тема", "bug", user_client.user.id)
    assert row.sent_at is not None


async def test_feedback_is_202_and_kept_when_smtp_is_down(user_client, session, monkeypatch):
    monkeypatch.setattr("app.services.feedback.aiosmtplib.SMTP", BrokenSMTP)
    r = await user_client.post("/api/v1/users/feedback", data=FORM)
    assert r.status_code == 202, r.text
    row = (await session.execute(select(Feedback))).scalar_one()
    assert row.message == "Что-то сломалось"
    assert row.sent_at is None  # сохранён, но не отправлен


@pytest.mark.parametrize(
    ("field", "length", "status"),
    [("subject", 200, 202), ("subject", 201, 422), ("message", 5000, 202), ("message", 5001, 422)],
)
async def test_feedback_length_limits(user_client, monkeypatch, field, length, status):
    monkeypatch.setattr("app.services.feedback.aiosmtplib.SMTP", FakeSMTP)
    data = {**FORM, field: "x" * length}
    r = await user_client.post("/api/v1/users/feedback", data=data)
    assert r.status_code == status, r.text


async def test_feedback_requires_auth(client):
    assert (await client.post("/api/v1/users/feedback", data=FORM)).status_code == 401
