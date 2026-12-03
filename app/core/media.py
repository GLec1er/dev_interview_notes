"""Раздача картинок контента (content/images/) по адресу {API_PREFIX}/media/<путь>."""

from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

from app.content.loader import CONTENT_DIR, IMAGES_DIR

MEDIA_DIR = CONTENT_DIR / IMAGES_DIR

# SVG, открытый напрямую по ссылке, — это документ: запрещаем в нём скрипты и внешние загрузки.
MEDIA_HEADERS = [
    (
        b"content-security-policy",
        b"default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    ),
    (b"x-content-type-options", b"nosniff"),
    # Имена файлов не хешируются: кэшируем на сутки, ETag перепроверяет изменения.
    (b"cache-control", b"public, max-age=86400"),
]


class MediaFiles(StaticFiles):
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        async def send_with_headers(message):
            if message["type"] == "http.response.start" and message["status"] < 400:
                headers = [
                    h
                    for h in message.get("headers", [])
                    if h[0] not in {k for k, _ in MEDIA_HEADERS}
                ]
                message = {**message, "headers": headers + MEDIA_HEADERS}
            await send(message)

        await super().__call__(scope, receive, send_with_headers)


def media_app() -> MediaFiles:
    # check_dir=False: каталога может не быть (нет ни одной картинки) — тогда просто 404
    return MediaFiles(directory=MEDIA_DIR, check_dir=False)
