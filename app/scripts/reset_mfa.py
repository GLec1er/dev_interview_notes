"""Аварийный сброс 2FA, если администратор потерял телефон и других админов нет.

Запуск на сервере: ``python -m app.scripts.reset_mfa admin@example.com``
(в проде: ``docker compose -f docker-compose.prod.yml exec api python -m app.scripts.reset_mfa <email>``).

Выключает 2FA, отзывает все сессии пользователя и пишет событие в журнал безопасности.
"""

import asyncio
import sys

from sqlalchemy import func, select

from app.db.database import AsyncSessionFactory
from app.db.models.auth import User
from app.repositories.user import UserRepository
from app.services.security_events import RequestMeta, SecurityEventType, record_event


async def main(email: str) -> int:
    async with AsyncSessionFactory() as session:
        user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
        if user is None:
            print(f"Пользователь {email} не найден")
            return 1
        repo = UserRepository(session)
        await repo.set_totp(user.id, None, None)
        await repo.revoke_sessions(user.id)
        await session.commit()
    await record_event(
        SecurityEventType.MFA_DISABLED,
        RequestMeta(user_agent="cli: app.scripts.reset_mfa"),
        user_id=user.id,
        email=user.email,
        details={"reset_by_cli": True},
    )
    print(f"2FA для {user.email} выключена, все сессии отозваны")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("Использование: python -m app.scripts.reset_mfa <email>")
        sys.exit(2)
    sys.exit(asyncio.run(main(sys.argv[1])))
