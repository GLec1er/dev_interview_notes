from datetime import datetime
from enum import Enum
from uuid import uuid4

from sqlalchemy import (
    TIMESTAMP,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy import (
    Enum as SQLEnum,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.ext.associationproxy import association_proxy
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.db.models.base import Base
from app.db.models.question_utils import QuestionCompletion, QuestionFavorite


class UserRole(str, Enum):
    USER = "user"
    ADMIN = "admin"


class User(Base):
    """Модель пользователя"""

    __tablename__ = "users"
    __table_args__ = (
        # Email уникален без учёта регистра (Ivan@Mail.ru == ivan@mail.ru)
        Index("uq_users_email_lower", text("lower(email)"), unique=True),
    )

    ############# Main fields #############
    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    first_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    avatar_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )

    ############# Security #############
    # deferred: хеш пароля не попадает ни в один SELECT users, кроме входа (undefer в login)
    password: Mapped[str] = mapped_column(
        Text,
        nullable=False,
        deferred=True,
    )
    email_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=True,
    )
    last_login: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )
    failed_login_attempts: Mapped[int] = mapped_column(
        Integer,
        default=0,
    )
    locked_until: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )
    token_version: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    # 2FA (TOTP). Секрет хранится зашифрованным Fernet (ключ из SECRET_KEY) и не попадает
    # в обычные SELECT (deferred). totp_enabled_at IS NULL — 2FA выключена (секрет может
    # лежать «на подтверждении» после setup). totp_last_step — защита от повтора кода.
    totp_secret_encrypted: Mapped[str | None] = mapped_column(Text, nullable=True, deferred=True)
    totp_enabled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None
    )
    totp_last_step: Mapped[int | None] = mapped_column(Integer, nullable=True, default=None)

    ############# Activity #############
    # Обновляется не чаще раза в несколько минут (app/services/security_events.touch_last_seen)
    last_seen_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, default=None, index=True
    )
    last_seen_ip: Mapped[str | None] = mapped_column(String(64), nullable=True, default=None)
    # Админка: критические события до этого момента отмечены просмотренными (журнал не меняется)
    security_reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
        comment="Критические события до этого момента админ отметил просмотренными",
    )

    ############# Practice #############
    daily_goal: Mapped[int | None] = mapped_column(
        SmallInteger,
        nullable=True,
        comment="Цель на день: сколько вопросов оценить (NULL — без цели)",
    )

    ############# Rules for permission #############
    role: Mapped[UserRole] = mapped_column(
        SQLEnum(UserRole),
        default=UserRole.USER,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        index=True,
    )
    # Устаревшая колонка: источник истины — role. Колонка остаётся одну версию
    # (expand/contract) и синхронизируется из role; удаляется следующей миграцией.
    is_admin_legacy: Mapped[bool] = mapped_column(
        "is_admin",
        Boolean,
        default=False,
    )

    ############# Time metadata #############
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    @property
    def is_admin(self) -> bool:
        """Вычисляется из role (ADMIN ⊇ USER)."""
        return self.role == UserRole.ADMIN

    @is_admin.setter
    def is_admin(self, value: bool) -> None:
        self.role = UserRole.ADMIN if value else UserRole.USER

    @property
    def mfa_enabled(self) -> bool:
        return self.totp_enabled_at is not None

    @validates("role")
    def _sync_legacy_flag(self, _key, role):
        self.is_admin_legacy = role == UserRole.ADMIN
        return role

    ############# Relationships #############
    # Авторство вопросов и ответов — только аудит: при удалении пользователя
    # created_by обнуляется на уровне БД, контент не удаляется.
    questions: Mapped[list["Question"]] = relationship(
        "Question",
        back_populates="user",
        foreign_keys="Question.created_by",
        passive_deletes=True,
        lazy="raise",
    )

    answers: Mapped[list["Answer"]] = relationship(
        "Answer",
        back_populates="user",
        foreign_keys="Answer.created_by",
        passive_deletes=True,
        lazy="raise",
    )

    completed_questions: Mapped[list["QuestionCompletion"]] = relationship(
        "QuestionCompletion",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="raise",
    )

    favorite_questions: Mapped[list["QuestionFavorite"]] = relationship(
        "QuestionFavorite",
        back_populates="user",
        cascade="all, delete-orphan",
        lazy="raise",
    )

    # Association proxy для прямого доступа к вопросам
    completed_question_objects = association_proxy(
        "completed_questions",
        "question",
    )

    favorite_question_objects = association_proxy(
        "favorite_questions",
        "question",
    )


class PasswordResetToken(Base):
    """Одноразовый токен сброса пароля. Хранится только sha256 токена."""

    __tablename__ = "password_reset_tokens"

    id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid4,
    )
    token_sha256: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        nullable=False,
    )
    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        default=None,
    )
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class AdminAuditLog(Base):
    """Журнал административных изменений (кто, что, когда)."""

    __tablename__ = "admin_audit_log"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    actor_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    entity: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    entity_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    diff: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)


class SecurityEvent(Base):
    """Журнал событий безопасности: входы, блокировки, отказы в доступе, 2FA, сессии.

    Пишется отдельной транзакцией (app/services/security_events), поэтому событие
    сохраняется, даже если сам запрос завершился ошибкой. Строки неизменяемы: UPDATE и
    DELETE запрещены триггером (кроме обнуления user_id при удалении пользователя).
    """

    __tablename__ = "security_events"
    __table_args__ = (Index("ix_security_events_type_created", "event_type", "created_at"),)

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    severity: Mapped[str] = mapped_column(
        String(10), nullable=False, default="info", comment="info | warning | critical"
    )
    user_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ip: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    user_agent: Mapped[str | None] = mapped_column(String(300), nullable=True)
    request_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    details: Mapped[dict | None] = mapped_column(JSONB, nullable=True)


class Feedback(Base):
    """Отзыв пользователя: сохраняется до отправки письма, чтобы сбой SMTP его не терял."""

    __tablename__ = "feedback"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    feedback_type: Mapped[str] = mapped_column(String(20), nullable=False)
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    sent_at: Mapped[datetime | None] = mapped_column(
        TIMESTAMP(timezone=True), nullable=True, comment="Когда письмо ушло; NULL — не отправлено"
    )
    read_at: Mapped[datetime | None] = mapped_column(
        TIMESTAMP(timezone=True), nullable=True, comment="Когда админ отметил прочитанным"
    )
    rating: Mapped[int | None] = mapped_column(
        SmallInteger, nullable=True, comment="Оценка сервиса 1..5; NULL — не поставлена"
    )
    page: Mapped[str | None] = mapped_column(
        String(300), nullable=True, comment="Страница, с которой отправлен отзыв"
    )


#: Предел размера аватара. Клиент ужимает фото до 320×320 WebP/JPEG (обычно 15–40 КБ).
AVATAR_MAX_BYTES = 256 * 1024


class UserAvatar(Base):
    """Загруженное фото профиля. Отдельная таблица: байты не тянутся в каждый SELECT users."""

    __tablename__ = "user_avatars"

    user_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    content: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    content_type: Mapped[str] = mapped_column(String(20), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False
    )
