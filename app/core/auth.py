import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

import jwt
from fastapi import HTTPException, status
from fastapi.security import HTTPBearer, OAuth2PasswordBearer
from jwt import InvalidTokenError
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from pwdlib.hashers.bcrypt import BcryptHasher
from starlette.concurrency import run_in_threadpool

from app.core.configs import settings
from app.schemas.user import Token  # noqa: F401

# Новые хеши — argon2id; старые ``$2b$`` продолжают проверяться и переписываются при входе.
password_hash = PasswordHash((Argon2Hasher(), BcryptHasher()))


def check_password_backend() -> None:
    """Fail fast if the hashing backend is missing or broken."""
    password_hash.hash("probe")


# OAuth2 для паролей
oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.app.api_prefix}/auth/login",
    auto_error=False,  # Не выбрасывать ошибку 401 автоматически
)

# Для API ключей (если нужно)
http_bearer = HTTPBearer(auto_error=False)


class SecurityUtils:
    """Утилиты для работы с безопасностью."""

    @staticmethod
    def verify_password(plain_password: str, hashed_password: str) -> bool:
        """Проверить пароль."""
        return password_hash.verify(plain_password, hashed_password)

    @staticmethod
    def verify_and_update(plain_password: str, hashed_password: str) -> tuple[bool, str | None]:
        """Проверить пароль; вторым значением вернуть новый хеш, если старый устарел."""
        return password_hash.verify_and_update(plain_password, hashed_password)

    @staticmethod
    def get_password_hash(password: str) -> str:
        """Хешировать пароль."""
        return password_hash.hash(password)

    @staticmethod
    async def averify_password(plain_password: str, hashed_password: str) -> bool:
        """Проверить пароль, не блокируя event loop."""
        return await run_in_threadpool(password_hash.verify, plain_password, hashed_password)

    @staticmethod
    async def averify_and_update(
        plain_password: str, hashed_password: str
    ) -> tuple[bool, str | None]:
        """Как verify_and_update, но не блокирует event loop."""
        return await run_in_threadpool(
            password_hash.verify_and_update, plain_password, hashed_password
        )

    @staticmethod
    async def aget_password_hash(password: str) -> str:
        """Хешировать пароль, не блокируя event loop."""
        return await run_in_threadpool(password_hash.hash, password)

    @staticmethod
    def _encode(claims: dict[str, Any], secret: str, token_type: str, lifetime: timedelta) -> str:
        now = datetime.now(timezone.utc)
        payload = {
            **claims,
            "iss": settings.auth.jwt_issuer,
            "aud": settings.auth.jwt_audience,
            "jti": uuid.uuid4().hex,
            "type": token_type,
            "iat": now,
            "exp": now + lifetime,
        }
        return jwt.encode(payload, secret, algorithm=settings.auth.algorithm)

    @staticmethod
    def create_access_token(data: dict[str, Any], expires_delta: timedelta | None = None) -> str:
        """Создать access токен."""
        lifetime = expires_delta or timedelta(minutes=settings.auth.access_token_expire_minutes)
        return SecurityUtils._encode(
            data, settings.auth.secret_key.get_secret_value(), "access", lifetime
        )

    @staticmethod
    def create_refresh_token(
        user_id: str,
        expires_delta: timedelta | None = None,
        token_version: int = 0,
    ) -> str:
        """Создать refresh токен."""
        lifetime = expires_delta or timedelta(days=settings.auth.refresh_token_expire_days)
        return SecurityUtils._encode(
            {"sub": str(user_id), "tv": token_version},
            settings.auth.refresh_secret_key.get_secret_value(),
            "refresh",
            lifetime,
        )

    @staticmethod
    def verify_token(
        token: str,
        is_refresh: bool = False,
    ) -> dict[str, Any]:
        """Верифицировать токен."""
        try:
            secret_key = (
                settings.auth.refresh_secret_key if is_refresh else settings.auth.secret_key
            )

            payload = jwt.decode(
                token,
                secret_key.get_secret_value(),
                algorithms=["HS256"],
                audience=settings.auth.jwt_audience,
                issuer=settings.auth.jwt_issuer,
                options={"require": ["exp", "iat", "type", "iss", "aud", "jti"]},
            )

            # Проверяем тип токена
            token_type = payload.get("type")
            if is_refresh and token_type != "refresh":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid token type",
                )
            elif not is_refresh and token_type != "access":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid token type",
                )

            return payload

        except InvalidTokenError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not validate credentials",
                headers={"WWW-Authenticate": "Bearer"},
            )

    def create_tokens(
        self,
        user_id: UUID,
        token_version: int = 0,
    ) -> Token:
        """Создать пару токенов."""
        access_token = self.create_access_token(
            data={"sub": str(user_id), "tv": token_version},
        )
        refresh_token = self.create_refresh_token(
            str(user_id),
            token_version=token_version,
        )

        return Token(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in=settings.auth.access_token_expire_minutes * 60,
        )


security = SecurityUtils()
