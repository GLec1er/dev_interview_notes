"""Аварийный сброс 2FA, если администратор потерял телефон и других админов нет.

Запуск на сервере: ``python -m app.scripts.reset_mfa admin@example.com``
(в проде: ``docker compose -f docker-compose.prod.yml exec api python -m app.scripts.reset_mfa <email>``).

Выключает 2FA, отзывает все сессии пользователя и пишет событие в журнал безопасности.
"""

import asyncio
import sys

from sqlalchemy import func, select, update

from app.db.database import AsyncSessionFactory
from app.db.models.auth import User
from app.services.security_events import RequestMeta, SecurityEventType, record_event

# Без app.repositories: при «холодном» запуске скрипта пакеты repositories и services
# импортируют друг друга по кругу (в приложении порядок импорта это скрывает).


async def main(email: str) -> int:
    async with AsyncSessionFactory() as session:
        user = await session.scalar(select(User).where(func.lower(User.email) == email.lower()))
        if user is None:
            print(f"Пользователь {email} не найден")
            return 1
        await session.execute(
            update(User)
            .where(User.id == user.id)
            .values(
                totp_secret_encrypted=None,
                totp_enabled_at=None,
                totp_last_step=None,
                token_version=User.token_version + 1,
                updated_at=func.now(),
            )
        )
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
