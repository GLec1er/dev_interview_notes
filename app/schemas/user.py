from datetime import datetime, timezone
from typing import ClassVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.core.configs import settings
from app.db.models.auth import UserRole

MAX_PASSWORD_BYTES = 72  # предел bcrypt; длиннее — ValueError в bcrypt>=5


def normalize_email(value):
    """strip().lower() до валидации EmailStr: Ivan@Mail.ru == ivan@mail.ru."""
    return value.strip().lower() if isinstance(value, str) else value


def check_password_strength(v: str) -> str:
    if len(v.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise ValueError(f"Пароль не должен быть длиннее {MAX_PASSWORD_BYTES} байт")
    if not any(c.islower() for c in v):
        raise ValueError("Пароль должен содержать хотя бы одну строчную букву")
    if not any(c.isupper() for c in v):
        raise ValueError("Пароль должен содержать хотя бы одну заглавную букву")
    if not any(c.isdigit() for c in v):
        raise ValueError("Пароль должен содержать хотя бы одну цифру")
    if not any(c in "!@#$%^&*()_+-=[]{}|;:,.<>?" for c in v):
        raise ValueError("Пароль должен содержать хотя бы один специальный символ")
    return v


# ==================== Main Schema ====================
class UserBase(BaseModel):
    """
    Базовая схема пользователя
    Ипользуется для общих полей пользователя (for response models).
    """

    first_name: str = Field(..., min_length=2, max_length=100, description="Имя пользователя")
    last_name: str = Field(..., min_length=2, max_length=100, description="Фамилия пользователя")
    email: EmailStr = Field(..., description="Email пользователя")
    avatar_url: str | None = Field(None, max_length=500, description="URL аватарки пользователя")


# ==================== Register Schema ====================
class UserCreate(UserBase):
    """Схема для создания пользователя."""

    password: str = Field(..., min_length=8, max_length=128, description="Пароль пользователя")

    disposable_domains: ClassVar[set[str]] = {
        "tempmail.com",
        "10minutemail.com",
        "guerrillamail.com",
        "mailinator.com",
        "yopmail.com",
        "dispostable.com",
        "trashmail.com",
        "sharklasers.com",
    }

    @field_validator("password")
    @classmethod
    def validate_password(cls, v: str) -> str:
        return check_password_strength(v)

    @field_validator("email", mode="before")
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)

    @field_validator("email")
    @classmethod
    def validate_email_domain(cls, v: str) -> str:
        local_part, domain = v.rsplit("@", 1)
        domain = domain.lower()

        if domain in cls.disposable_domains:
            raise ValueError("Использование временных email запрещено")

        return v


# ==================== Login Schema ====================
class UserLogin(BaseModel):
    email: EmailStr = Field(..., min_length=1, max_length=100, description="Email пользователя")

    @field_validator("email", mode="before")
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)

    password: str = Field(..., min_length=1, max_length=128, description="Пароль пользователя")
    otp_code: str | None = Field(
        None,
        max_length=12,
        description="Код из приложения-аутентификатора, если у аккаунта включена 2FA",
    )


class UserInternal(BaseModel):
    id: UUID
    email: EmailStr
    password: str
    first_name: str
    last_name: str
    is_active: bool
    failed_login_attempts: int
    locked_until: datetime | None
    last_login: datetime | None

    @field_validator("locked_until", "last_login", mode="before")
    @classmethod
    def ensure_timezone(cls, v: datetime | None) -> datetime | None:
        if v is None:
            return None
        # Если datetime naive (без часового пояса) - добавляем UTC
        if v.tzinfo is None:
            return v.replace(tzinfo=timezone.utc)
        return v

    model_config = ConfigDict(from_attributes=True)


# ================ User Schemas ====================
class UserMe(UserBase):
    id: UUID
    role: UserRole = Field(
        ...,
        description="Роль пользователя",
    )
    email_verified: bool = Field(
        ...,
        description="Подтвержден ли email",
    )
    is_active: bool = Field(
        ...,
        description="Активен ли пользователь",
    )
    is_admin: bool = Field(
        ...,
        description="Является ли администратором",
    )
    last_login: datetime | None = Field(None, description="Последний вход")

    model_config = ConfigDict(from_attributes=True)


class UserUpdate(BaseModel):
    """Схема для обновления профиля пользователя"""

    first_name: str | None = Field(
        None, min_length=2, max_length=100, description="Имя пользователя"
    )
    last_name: str | None = Field(
        None, min_length=2, max_length=100, description="Фамилия пользователя"
    )
    avatar_url: str | None = Field(None, max_length=500, description="URL аватарки пользователя")


# ==================== Auth Schemas ====================
class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = settings.auth.access_token_expire_minutes * 60


class UserAdminBase(BaseModel):
    id: UUID
    first_name: str = Field(..., min_length=2, max_length=100, description="Имя пользователя")
    last_name: str = Field(..., min_length=2, max_length=100, description="Фамилия пользователя")
    email: EmailStr = Field(..., description="Email пользователя")
    avatar_url: str | None = Field(None, max_length=500, description="URL аватарки пользователя")
    is_active: bool = Field(
        ...,
        description="Активен ли пользователь",
    )
    is_admin: bool = Field(
        ...,
        description="Является ли администратором",
    )
    last_login: datetime | None = Field(
        None,
        description="Последний вход",
    )
    role: UserRole = Field(
        ...,
        description="Роль пользователя",
    )
    email_verified: bool = Field(
        ...,
        description="Подтвержден ли email",
    )
    created_at: datetime
    updated_at: datetime
    last_seen_at: datetime | None = Field(None, description="Последняя активность")
    last_seen_ip: str | None = Field(None, description="IP последней активности")
    locked_until: datetime | None = Field(None, description="Заблокирован после неудачных входов")
    failed_login_attempts: int = Field(0, description="Неудачных попыток входа подряд")
    mfa_enabled: bool = Field(False, description="Включена ли 2FA")

    model_config = ConfigDict(from_attributes=True)


def _is_admin_to_role(data):
    """Устаревший is_admin на входе превращается в role (role — единственный источник).

    Противоречие (role=user, is_admin=true) — ошибка валидации (422).
    """
    if isinstance(data, dict) and "is_admin" in data:
        data = dict(data)
        flag = data.pop("is_admin")
        if flag is None:
            raise ValueError("is_admin must not be null")
        derived = UserRole.ADMIN if flag else UserRole.USER
        if "role" in data and data["role"] is not None and UserRole(data["role"]) != derived:
            raise ValueError("role and is_admin are inconsistent")
        data.setdefault("role", derived)
    return data


class UserUpdateAdminBase(BaseModel):
    @field_validator("email", mode="before", check_fields=False)
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)

    first_name: str = Field(..., min_length=2, max_length=100, description="Имя пользователя")
    last_name: str = Field(..., min_length=2, max_length=100, description="Фамилия пользователя")
    email: EmailStr = Field(..., description="Email пользователя")
    avatar_url: str | None = Field(None, max_length=500, description="URL аватарки пользователя")
    is_active: bool = Field(
        ...,
        description="Активен ли пользователь",
    )
    role: UserRole = Field(
        UserRole.USER,
        description="Роль пользователя",
    )

    @model_validator(mode="before")
    @classmethod
    def _legacy_is_admin(cls, data):
        return _is_admin_to_role(data)


class UserPatchAdmin(BaseModel):
    """Частичное обновление пользователя админом (только переданные поля)."""

    first_name: str | None = Field(None, min_length=2, max_length=100)
    last_name: str | None = Field(None, min_length=2, max_length=100)
    email: EmailStr | None = None
    avatar_url: str | None = Field(None, max_length=500)
    is_active: bool | None = None
    role: UserRole | None = None

    @model_validator(mode="before")
    @classmethod
    def _legacy_is_admin(cls, data):
        return _is_admin_to_role(data)

    @model_validator(mode="after")
    def _no_nulls(self):
        # Явный null в NOT NULL-колонке дал бы 500 (NotNullViolation)
        for name in ("first_name", "last_name", "email", "is_active", "role"):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} must not be null")
        return self

    @field_validator("email", mode="before")
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)


# ==================== Forgot / Reset Password Schemas ====================
class ForgotPasswordRequest(BaseModel):
    """Схема для запроса восстановления пароля."""

    email: EmailStr = Field(..., description="Email пользователя для восстановления пароля")

    @field_validator("email", mode="before")
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)


class ForgotPasswordResponse(BaseModel):
    """Одинаковый ответ независимо от того, существует ли аккаунт."""

    message: str = Field(..., description="Сообщение об операции")


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=20, max_length=200, description="Токен из письма")
    new_password: str = Field(..., min_length=8, max_length=128, description="Новый пароль")

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        return check_password_strength(v)
