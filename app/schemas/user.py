from datetime import datetime, timezone
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator
from typing import ClassVar, Optional
from uuid import UUID

from app.core.configs import settings
from app.db.models.auth import UserRole


def normalize_email(value):
    """strip().lower() до валидации EmailStr: Ivan@Mail.ru == ivan@mail.ru."""
    return value.strip().lower() if isinstance(value, str) else value


def check_password_strength(v: str) -> str:
    if not any(c.islower() for c in v):
        raise ValueError('Пароль должен содержать хотя бы одну строчную букву')
    if not any(c.isupper() for c in v):
        raise ValueError('Пароль должен содержать хотя бы одну заглавную букву')
    if not any(c.isdigit() for c in v):
        raise ValueError('Пароль должен содержать хотя бы одну цифру')
    if not any(c in "!@#$%^&*()_+-=[]{}|;:,.<>?" for c in v):
        raise ValueError('Пароль должен содержать хотя бы один специальный символ')
    return v


def sync_role_and_admin(model) -> None:
    """Единственное место, где role и is_admin приводятся в соответствие.

    Передана одна из пары — вторая выводится; переданы обе и они противоречат — ошибка.
    """
    fields = model.model_fields_set
    if "role" in fields and "is_admin" in fields:
        if (model.role == UserRole.ADMIN) != bool(model.is_admin):
            raise ValueError("role and is_admin are inconsistent")
    elif "role" in fields and model.role is not None:
        model.is_admin = model.role == UserRole.ADMIN
    elif "is_admin" in fields and model.is_admin is not None:
        model.role = UserRole.ADMIN if model.is_admin else UserRole.USER


# ==================== Main Schema ====================
class UserBase(BaseModel):
    """
    Базовая схема пользователя
    Ипользуется для общих полей пользователя (for response models).
    """
    first_name: str = Field(
        ..., 
        min_length=2, 
        max_length=100,
        description="Имя пользователя"
    )
    last_name: str = Field(
        ..., 
        min_length=2, 
        max_length=100,
        description="Фамилия пользователя"
    )
    email: EmailStr = Field(
        ...,
        description="Email пользователя"
    )
    avatar_url: Optional[str] = Field(
        None,
        max_length=500,
        description="URL аватарки пользователя"
    )


# ==================== Register Schema ====================
class UserCreate(UserBase):
    """Схема для создания пользователя."""
    password: str = Field(
        ..., 
        min_length=8,
        max_length=128,
        description="Пароль пользователя"
    )

    disposable_domains: ClassVar[set[str]] = {
        'tempmail.com', '10minutemail.com', 'guerrillamail.com',
        'mailinator.com', 'yopmail.com', 'dispostable.com',
        'trashmail.com', 'sharklasers.com'
    }
    
    @field_validator('password')
    @classmethod
    def validate_password(cls, v: str) -> str:
        return check_password_strength(v)

    @field_validator('email', mode='before')
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)
    
    @field_validator('email')
    @classmethod
    def validate_email_domain(cls, v: str) -> str:
        local_part, domain = v.rsplit('@', 1)
        domain = domain.lower()

        if domain in cls.disposable_domains:
            raise ValueError('Использование временных email запрещено')

        return v


# ==================== Login Schema ====================
class UserLogin(BaseModel):
    email: EmailStr = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Email пользователя"
    )

    @field_validator('email', mode='before')
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)

    password: str = Field(
        ...,
        min_length=1,
        max_length=128,
        description="Пароль пользователя"
    )


class UserInternal(BaseModel):
    id: UUID
    email: EmailStr
    password: str
    first_name: str
    last_name: str
    is_active: bool
    failed_login_attempts: int
    locked_until: Optional[datetime]
    last_login: Optional[datetime]

    @field_validator('locked_until', 'last_login', mode='before')
    @classmethod
    def ensure_timezone(cls, v: Optional[datetime]) -> Optional[datetime]:
        if v is None:
            return None
        # Если datetime naive (без часового пояса) - добавляем UTC
        if v.tzinfo is None:
            return v.replace(tzinfo=timezone.utc)
        return v

    class Config:
        from_attributes = True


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
    last_login: Optional[datetime] = Field(None, description="Последний вход")
    
    class Config:
        from_attributes = True


class UserUpdate(BaseModel):
    """Схема для обновления профиля пользователя"""
    first_name: Optional[str] = Field(
        None,
        min_length=2,
        max_length=100,
        description="Имя пользователя"
    )
    last_name: Optional[str] = Field(
        None,
        min_length=2,
        max_length=100,
        description="Фамилия пользователя"
    )
    avatar_url: Optional[str] = Field(
        None,
        max_length=500,
        description="URL аватарки пользователя"
    )


# ==================== Auth Schemas ====================
class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = settings.auth.access_token_expire_minutes * 60



class UserAdminBase(BaseModel):
    id: UUID
    first_name: str = Field(
        ..., 
        min_length=2, 
        max_length=100,
        description="Имя пользователя"
    )
    last_name: str = Field(
        ..., 
        min_length=2, 
        max_length=100,
        description="Фамилия пользователя"
    )
    email: EmailStr = Field(
        ...,
        description="Email пользователя"
    )
    avatar_url: Optional[str] = Field(
        None,
        max_length=500,
        description="URL аватарки пользователя"
    )
    is_active: bool = Field(
        ..., 
        description="Активен ли пользователь",
    )
    is_admin: bool = Field(
        ..., 
        description="Является ли администратором",
    )
    last_login: Optional[datetime] = Field(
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


class UserUpdateAdminBase(BaseModel):
    @field_validator('email', mode='before', check_fields=False)
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)

    first_name: str = Field(
        ..., 
        min_length=2, 
        max_length=100,
        description="Имя пользователя"
    )
    last_name: str = Field(
        ..., 
        min_length=2, 
        max_length=100,
        description="Фамилия пользователя"
    )
    email: EmailStr = Field(
        ...,
        description="Email пользователя"
    )
    avatar_url: Optional[str] = Field(
        None,
        max_length=500,
        description="URL аватарки пользователя"
    )
    is_active: bool = Field(
        ..., 
        description="Активен ли пользователь",
    )
    is_admin: bool = Field(
        False, 
        description="Является ли администратором",
    )
    last_login: Optional[datetime] = Field(
        None, 
        description="Последний вход",
    )
    role: UserRole = Field(
        UserRole.USER, 
        description="Роль пользователя",
    )
    email_verified: bool = Field(
        False, 
        description="Подтвержден ли email",
    )

    @model_validator(mode='after')
    def sync_role(self):
        sync_role_and_admin(self)
        return self


class UserPatchAdmin(BaseModel):
    """Частичное обновление пользователя админом (только переданные поля)."""
    first_name: Optional[str] = Field(None, min_length=2, max_length=100)
    last_name: Optional[str] = Field(None, min_length=2, max_length=100)
    email: Optional[EmailStr] = None
    avatar_url: Optional[str] = Field(None, max_length=500)
    is_active: Optional[bool] = None
    is_admin: Optional[bool] = None
    role: Optional[UserRole] = None
    email_verified: Optional[bool] = None

    @field_validator('email', mode='before')
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)

    @model_validator(mode='after')
    def no_nulls_and_sync_role(self):
        # Явный null в NOT NULL-колонке дал бы 500 (NotNullViolation)
        for name in ('first_name', 'last_name', 'email', 'is_active', 'is_admin', 'role', 'email_verified'):
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} must not be null")
        sync_role_and_admin(self)
        return self


# ==================== Forgot / Reset Password Schemas ====================
class ForgotPasswordRequest(BaseModel):
    """Схема для запроса восстановления пароля."""
    email: EmailStr = Field(
        ...,
        description="Email пользователя для восстановления пароля"
    )

    @field_validator('email', mode='before')
    @classmethod
    def lower_email(cls, v):
        return normalize_email(v)


class ForgotPasswordResponse(BaseModel):
    """Одинаковый ответ независимо от того, существует ли аккаунт."""
    message: str = Field(
        ...,
        description="Сообщение об операции"
    )


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=20, max_length=200, description="Токен из письма")
    new_password: str = Field(..., min_length=8, max_length=128, description="Новый пароль")

    @field_validator('new_password')
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        return check_password_strength(v)
