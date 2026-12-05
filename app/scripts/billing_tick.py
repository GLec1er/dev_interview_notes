"""Закрывает подписки с истёкшим периодом. Запуск по cron: ``python -m app.scripts.billing_tick``.

Доступ и без этого скрипта пропадает вовремя (проверка смотрит на ``current_period_end``);
скрипт только приводит статусы в порядок, чтобы можно было оформить новую подписку и
видеть в админке честное состояние. С реальным провайдером здесь же будут автосписания.
"""

import asyncio

from app.core.loggers import log
from app.db.database import AsyncSessionFactory
from app.services.billing.service import expire_due


async def main() -> int:
    async with AsyncSessionFactory() as session:
        expired = await expire_due(session)
        await session.commit()
    log.info(f"billing_tick: expired {expired} subscription(s)")
    return expired


if __name__ == "__main__":
    asyncio.run(main())
