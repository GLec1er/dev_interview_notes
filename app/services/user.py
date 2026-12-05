import asyncio
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, NoReturn

from fastapi import BackgroundTasks
from pwdlib.exceptions import PwdlibError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import totp
from app.core.auth import SecurityUtils
from app.core.configs import settings
from app.core.loggers import log
from app.repositories.password_reset import PasswordResetRepository
from app.repositories.user import UserRepository
from app.schemas.user import UserCreate, UserLogin
from app.services.email import EmailService
from app.services.security_events import (
    RequestMeta,
    SecurityEventType,
    ip_seen_for_user,
    prime_last_seen,
    record_event,
)

RESET_COOLDOWN_SECONDS = 60


class MfaRequiredError(ValueError):
    """Пароль верный, но у аккаунта включена 2FA и код не передан."""


class AuthService:
    """Сервис аутентификации."""

    def __init__(
        self,
        user_repository: UserRepository,
        security: SecurityUtils,
        email_service: EmailService = None,
    ):
        self.user_repository = user_repository
        self.security = security
        self.email_service = email_service or EmailService()

    @classmethod
    def from_session(cls, session: AsyncSession) -> "AuthService":
        """Создать сервис из сессии."""
        user_repository = UserRepository(session)
        security = SecurityUtils()
        email_service = EmailService()
        return cls(user_repository, security, email_service)

    async def register(
        self,
        user_data: UserCreate,
    ) -> dict[str, Any]:
        """Регистрация нового пользователя."""
        user = await self.user_repository.create(user_data=user_data)
        log.info(f"✅ Пользователь зарегистрирован: {user.email}")
        return user

    async def login(
        self,
        login_data: UserLogin,
        meta: RequestMeta | None = None,
        background_tasks: BackgroundTasks | None = None,
    ) -> dict[str, Any]:
        """Аутентификация пользователя (пароль, затем код 2FA, если она включена)."""
        meta = meta or RequestMeta()
        email = login_data.email.lower().strip()

        current_time = datetime.now(timezone.utc)
        await asyncio.sleep(0.1)

        # 1. Получаем пользователя
        user = await self.user_repository.get_for_login(login_data.email.lower().strip())
        if not user:
            log.warning(f"⚠️ Попытка входа с несуществующим email: {login_data.email[:10]}...")
            await record_event(
                SecurityEventType.LOGIN_FAILED,
                meta,
                email=email,
                details={"reason": "unknown_email"},
            )
            raise ValueError("Invalid credentials")

        # 2. Проверяем/разблокируем при необходимости
        await self.user_repository.unlock_user_if_expired(user.id)
        await self.user_repository.session.commit()

        # 3. Перечитываем пользователя после возможной разблокировки
        user = await self.user_repository.get(user.id)
        if not user:
            raise ValueError("User not found")

        # 4. Проверяем, не заблокирован ли он сейчас
        if user.locked_until and user.locked_until > current_time:
            lock_time_min = (user.locked_until - current_time).total_seconds() // 60
            log.warning(
                f"🚫 Заблокированный аккаунт: {user.email}, осталось: {int(lock_time_min)} мин"
            )
            await record_event(
                SecurityEventType.LOGIN_FAILED,
                meta,
                user_id=user.id,
                email=user.email,
                details={"reason": "locked"},
            )
            raise ValueError(
                f"Account is temporarily locked. Try again in {int(lock_time_min)} minutes"
            )

        # 5. Проверяем пароль
        # Ошибки бэкенда хеширования не глушим: это 500, а не «неверный пароль»
        try:
            password_valid, new_hash = await self.security.averify_and_update(
                login_data.password, user.password
            )
        except (PwdlibError, ValueError) as e:
            # Нераспознаваемый хеш в БД: наружу общий ответ, внутри — error и учёт попытки
            log.error(
                f"❌ Нераспознаваемый хеш пароля у пользователя {user.id}: {type(e).__name__}"
            )
            password_valid, new_hash = False, None

        if not password_valid:
            await self._fail_attempt(user, meta, current_time, "bad_password")

        # 6b. 2FA: пароль верный, нужен код из приложения
        if user.totp_enabled_at is not None:
            await self._check_otp(user, login_data.otp_code, meta, current_time)

        # 7. ✅ Успешный вход — сбрасываем счётчик
        await self.user_repository.reset_failed_login_attempts(user.id)

        # 7b. Старый хеш (bcrypt) молча заменяем на актуальный (argon2id)
        if new_hash:
            await self.user_repository.rehash_password(user.id, new_hash)

        # 8. Обновляем last_login
        await self.user_repository.update_last_login(user.id, meta.ip)
        await self.user_repository.session.commit()
        prime_last_seen(user.id)

        log.info(f"✅ Успешный вход: {user.email}")
        await self._record_success(user, meta, background_tasks)
        return {
            "user": user,
            "tokens": self.security.create_tokens(user.id, user.token_version),
        }

    async def _fail_attempt(
        self, user, meta: RequestMeta, current_time: datetime, reason: str
    ) -> NoReturn:
        """Учесть неудачную попытку (пароль или код 2FA) и бросить ValueError."""
        attempts, locked_until = await self.user_repository.increment_failed_login_attempts(user.id)
        # Счётчик должен сохраниться, хотя дальше будет исключение (транзакция откатится)
        await self.user_repository.session.commit()

        if locked_until and locked_until > current_time:
            lock_time_min = (locked_until - current_time).total_seconds() // 60
            log.warning(f"🚫 Аккаунт заблокирован после {attempts} попыток: {user.email}")
            await record_event(
                SecurityEventType.ACCOUNT_LOCKED,
                meta,
                user_id=user.id,
                email=user.email,
                details={"reason": reason, "attempts": attempts, "minutes": int(lock_time_min)},
            )
            raise ValueError(
                f"Too many failed attempts. Account locked for {int(lock_time_min)} minutes"
            )

        log.warning(f"⚠️ Неудачный вход ({reason}): {user.email}, попытка #{attempts}")
        await record_event(
            SecurityEventType.MFA_FAILED if reason == "bad_otp" else SecurityEventType.LOGIN_FAILED,
            meta,
            user_id=user.id,
            email=user.email,
            details={"reason": reason, "attempts": attempts},
        )
        raise ValueError("Invalid otp code" if reason == "bad_otp" else "Invalid credentials")

    async def _check_otp(
        self, user, otp_code: str | None, meta: RequestMeta, current_time: datetime
    ) -> None:
        if not otp_code or not otp_code.strip():
            # Не попытка: первый шаг входа, фронт покажет поле для кода
            raise MfaRequiredError("mfa_required")
        stored = await self.user_repository.get_totp_secret(user.id)
        secret = totp.decrypt_secret(stored)
        if secret is None:
            log.error(f"❌ Секрет 2FA пользователя {user.id} не расшифровывается (SECRET_KEY?)")
        step = totp.verify(secret, otp_code, user.totp_last_step) if secret else None
        if step is None:
            await self._fail_attempt(user, meta, current_time, "bad_otp")
        await self.user_repository.set_totp_last_step(user.id, step)

    async def _record_success(
        self, user, meta: RequestMeta, background_tasks: BackgroundTasks | None
    ) -> None:
        is_admin = getattr(user, "is_admin", False)
        if is_admin and not await ip_seen_for_user(user.id, meta.ip):
            await record_event(
                SecurityEventType.ADMIN_LOGIN_NEW_IP,
                meta,
                user_id=user.id,
                email=user.email,
            )
            if background_tasks is not None:
                background_tasks.add_task(
                    self.email_service.send_security_alert,
                    user.email,
                    user.first_name,
                    "Вход в аккаунт администратора с нового IP",
                    [
                        f"IP: {meta.ip or 'неизвестен'}",
                        f"Браузер: {meta.user_agent or 'неизвестен'}",
                        "Если это были не вы — смените пароль и отзовите сессии в админке.",
                    ],
                )
        await record_event(
            SecurityEventType.LOGIN_SUCCESS,
            meta,
            user_id=user.id,
            email=user.email,
            details={"admin": is_admin, "mfa": user.totp_enabled_at is not None},
        )

    @staticmethod
    def hash_reset_token(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    async def request_password_reset(
        self,
        email: str,
        background_tasks: BackgroundTasks,
    ) -> None:
        """
        Запрос восстановления пароля.

        Ничего не сообщает вызывающему о существовании аккаунта: для неизвестного
        email просто выходит. Для известного — сохраняет sha256 одноразового токена,
        коммитит и ставит отправку письма в BackgroundTasks (уже после commit).
        """
        email = email.lower().strip()
        user = await self.user_repository.get_by(email=email, is_active=True)
        if not user:
            log.info("Запрос восстановления для неизвестного email")
            return

        now = datetime.now(timezone.utc)
        token = secrets.token_urlsafe(32)
        expires_at = now + timedelta(
            minutes=settings.email.password_reset_expire_minutes,
        )

        reset_repo = PasswordResetRepository(self.user_repository.session)
        # Лимит по email: свежий токен уже есть — новый не выпускаем и письмо не шлём
        if await reset_repo.has_recent(user.id, RESET_COOLDOWN_SECONDS):
            log.info("Повторный запрос сброса пароля в пределах cooldown, письмо не отправлено")
            return
        await reset_repo.invalidate_active(user.id, now)
        await reset_repo.create(user.id, self.hash_reset_token(token), expires_at)
        await self.user_repository.session.commit()

        reset_url = f"{settings.email.frontend_base_url.rstrip('/')}/reset-password?token={token}"
        background_tasks.add_task(
            self.email_service.send_password_reset_email,
            user.email,
            user.first_name,
            reset_url,
        )

    async def reset_password(self, token: str, new_password: str) -> Any:
        """Сменить пароль по одноразовому токену; вернуть id пользователя.

        ValueError — токен недействителен.
        """
        session = self.user_repository.session
        now = datetime.now(timezone.utc)

        reset_repo = PasswordResetRepository(session)
        token_hash = self.hash_reset_token(token)
        # Сначала дешёвая проверка: с мусорным токеном хеширование пароля не запускаем
        if not await reset_repo.is_valid(token_hash, now):
            await session.rollback()
            raise ValueError("Invalid or expired token")

        # Хеш считаем до consume: он медленный, не держим блокировку строки
        hashed_password = await self.security.aget_password_hash(new_password)

        user_id = await reset_repo.consume(token_hash, now)
        if user_id is None:
            await session.rollback()
            raise ValueError("Invalid or expired token")

        await self.user_repository.set_password_no_commit(user_id, hashed_password)
        await session.commit()
        log.info(f"✅ Пароль сброшен по токену для пользователя: {user_id}")
        return user_id
