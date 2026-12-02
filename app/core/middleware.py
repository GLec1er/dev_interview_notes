"""ASGI middleware: request_id и извлечение токена из cookie."""

import re
import time
import uuid

from loguru import logger
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{8,64}$")


class RequestIdMiddleware:
    """request_id (из безопасного X-Request-ID или новый), контекст логов и access-лог."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = dict(scope["headers"]).get(b"x-request-id", b"").decode("latin-1")
        request_id = incoming if _REQUEST_ID_RE.match(incoming) else uuid.uuid4().hex
        scope.setdefault("state", {})["request_id"] = request_id

        status_code = 500
        started = time.perf_counter()

        async def send_with_id(message: Message) -> None:
            nonlocal status_code
            if message["type"] == "http.response.start":
                status_code = message["status"]
                MutableHeaders(scope=message)["X-Request-ID"] = request_id
            await send(message)

        with logger.contextualize(request_id=request_id):
            try:
                await self.app(scope, receive, send_with_id)
            finally:
                duration_ms = (time.perf_counter() - started) * 1000
                logger.bind(
                    method=scope["method"],
                    path=scope["path"],
                    status=status_code,
                    duration_ms=round(duration_ms, 1),
                ).info(f"{scope['method']} {scope['path']} {status_code} {duration_ms:.1f}ms")


class CookieAuthMiddleware:
    """Если токен лежит в cookie, а заголовка Authorization нет — подставляет его."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            headers = list(scope["headers"])
            names = {k for k, _ in headers}
            if b"authorization" not in names:
                cookie = dict(headers).get(b"cookie", b"").decode("latin-1")
                token = _cookie_value(cookie, "access_token")
                if token:
                    headers.append((b"authorization", f"Bearer {token}".encode()))
                    scope = {**scope, "headers": headers}
        await self.app(scope, receive, send)


def _cookie_value(cookie_header: str, name: str) -> str | None:
    from http.cookies import CookieError, SimpleCookie

    if not cookie_header:
        return None
    jar = SimpleCookie()
    try:
        jar.load(cookie_header)
    except CookieError:
        return None
    morsel = jar.get(name)
    return morsel.value if morsel else None
