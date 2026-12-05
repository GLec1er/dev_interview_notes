"""Добавляет в базу источники вакансий из app/services/jobs/data/sources.json.

Идемпотентно: существующие строки (и правки админа) не меняются. Заодно досчитывает
подборки («Для переезда», «Валютная удалёнка») у вакансий, собранных до их появления. Запускается вместе с
миграциями в docker-compose.prod.yml: ``python -m app.scripts.jobs_sources``.
"""

import asyncio

from app.core.loggers import log
from app.db.database import AsyncSessionFactory
from app.services.jobs.sources import backfill_signals, sync_sources


async def main() -> int:
    async with AsyncSessionFactory() as session:
        added = await sync_sources(session)
        await session.commit()
        signals = await backfill_signals(session)
        await session.commit()
    log.info(f"jobs_sources: added {added} source(s), backfilled {signals} posting(s)")
    return added


if __name__ == "__main__":
    asyncio.run(main())
