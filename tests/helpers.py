"""Перечисление роутов, не зависящее от внутреннего устройства FastAPI/Starlette."""

from fastapi.routing import APIRoute


def iter_api_routes():
    """Все APIRoute из подключённых роутеров (пути уже содержат префикс роутера)."""
    from app.core.main import ROUTERS

    for router in ROUTERS:
        for route in router.routes:
            if isinstance(route, APIRoute):
                yield route
