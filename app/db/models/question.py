"""SQLAlchemy models для базы данных."""

from datetime import datetime
from enum import Enum
from typing import Any, Optional
from uuid import uuid4

from sqlalchemy import (
    TEXT,
    TIMESTAMP,
    Boolean,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy import (
    Enum as SQLEnum,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.ext.associationproxy import association_proxy
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.db.models.base import Base, ContentManagedMixin
from app.db.models.question_utils import QuestionCompletion, QuestionFavorite


class DifficultyQuestionLevel(str, Enum):
    """Уровни сложности вопросов."""

    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


class ContentType(str, Enum):
    """Типы блоков контента."""

    HEADING = "heading"
    PARAGRAPH = "paragraph"
    CODE = "code"
    INFO = "info"
    WARNING = "warning"
    IMAGE = "image"
    DIAGRAM = "diagram"
    # Задание-конструктор: кандидат собирает решение из блоков (см. app/content/loader.py BuildTask)
    CONSTRUCTOR = "constructor"
    # Задача с запуском кода: стартовый код и тесты (см. app/content/loader.py PracticeTask)
    PRACTICE = "practice"


class ProgrammingLanguage(str, Enum):
    """Поддерживаемые языки программирования."""

    PYTHON = "python"
    SQL = "sql"
    BASH = "bash"
    HTML = "html"
    CSS = "css"
    JSON = "json"
    YAML = "yaml"
    MARKDOWN = "markdown"
    TEXT = "text"
    OTHER = "other"


class LevelCompanyInterview(str, Enum):
    """Уровни компаний по сложности интервью."""

    JUNIOR = "junior"
    MIDDLE = "middle"
    SENIOR = "senior"


class Company(ContentManagedMixin, Base):
    """Модель компании."""

    __tablename__ = "companies"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(
        String(200), nullable=False, index=True, comment="Название компании"
    )
    level: Mapped[LevelCompanyInterview] = mapped_column(
        SQLEnum(LevelCompanyInterview),
        nullable=True,
        default=LevelCompanyInterview.JUNIOR.value,
        index=True,
        comment="Уровень сложности интервью в компании",
    )
    slug: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True, comment="Уникальный слаг компании"
    )
    description: Mapped[str | None] = mapped_column(
        TEXT, nullable=True, comment="Описание компании"
    )
    logo_url: Mapped[str | None] = mapped_column(
        String(500), nullable=True, comment="URL логотипа компании"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, index=True, comment="Активна ли компания"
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

    ############# Relationships #############
    questions: Mapped[list["Question"]] = relationship(
        "Question",
        back_populates="company",
        cascade="all, delete-orphan",
        lazy="raise",
    )

    ############# Validations #############
    @validates("name")
    def validate_name(self, key, name):
        """Валидация названия компании."""
        if not name or len(name.strip()) == 0:
            raise ValueError("Название компании не может быть пустым")
        return name.strip()

    __table_args__ = (
        # Уникальный индекс для slug
        Index("idx_companies_slug_active", "slug", "is_active"),
    )


class Question(ContentManagedMixin, Base):
    """Модель вопроса."""

    __tablename__ = "questions"

    ############# Main fields #############
    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    title: Mapped[str] = mapped_column(
        String(500), nullable=False, index=True, comment="Заголовок вопроса"
    )
    slug: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False, index=True, comment="Уникальный слаг вопроса"
    )
    content: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, comment="Блоки контента в структурированном формате"
    )
    difficulty: Mapped[DifficultyQuestionLevel] = mapped_column(
        SQLEnum(DifficultyQuestionLevel),
        nullable=False,
        index=True,
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        index=True,
    )
    position: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
        comment="Порядок вопроса внутри категории (стабильный «следующий вопрос»)",
    )
    hints: Mapped[list[str]] = mapped_column(
        JSONB,
        nullable=False,
        default=list,
        server_default="[]",
        comment="Подсказки перед эталоном: [с чего зайти, план ответа]",
    )

    # Связь с компанией
    company_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
        comment="ID компании, связанной с вопросом",
    )

    category_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("categories.id", ondelete="SET NULL"),
        nullable=False,
        index=True,
        comment="ID категории вопроса",
    )

    created_by: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
        comment="Кто создал запись (только для аудита; права на неё не даёт)",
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

    ############# Relationships #############
    user: Mapped["User"] = relationship(
        "User",
        back_populates="questions",
        foreign_keys="Question.created_by",
        lazy="raise",
    )

    answers: Mapped[list["Answer"]] = relationship(
        "Answer", back_populates="question", cascade="all, delete-orphan", lazy="raise"
    )

    category: Mapped["Category"] = relationship(
        "Category",
        back_populates="questions",
        lazy="raise",
    )

    company: Mapped[Optional["Company"]] = relationship(
        "Company",
        back_populates="questions",
        lazy="raise",
    )

    # Компании, на собеседованиях которых встречался вопрос. Колонка company_id
    # осталась от связи один-ко-многим и больше не заполняется из API.
    company_links: Mapped[list["QuestionCompany"]] = relationship(
        "QuestionCompany",
        back_populates="question",
        cascade="all, delete-orphan",
        lazy="raise",
        order_by="QuestionCompany.created_at",
    )

    completions: Mapped[list[QuestionCompletion]] = relationship(
        "QuestionCompletion",
        back_populates="question",
        cascade="all, delete-orphan",
        lazy="raise",
    )

    favorites: Mapped[list[QuestionFavorite]] = relationship(
        "QuestionFavorite",
        back_populates="question",
        cascade="all, delete-orphan",
        lazy="raise",
    )

    # Association proxy для прямого доступа к пользователям
    completed_by_users = association_proxy("completions", "user")

    # Association proxy для прямого доступа к пользователям
    favorited_by_users = association_proxy("favorites", "user")

    ############# Validations #############
    @validates("content")
    def validate_content_blocks(self, key, contents):
        """Валидация блоков контента ответа."""
        from app.validators import validate_content_structure

        return validate_content_structure(contents)

    # @hybrid_property
    # def has_code(self) -> bool:
    #     """Проверяет, есть ли в вопросе код."""
    #     return any(block['type'] == ContentType.CODE for block in self.content)

    __table_args__ = (
        # Индекс для поиска по JSON полям
        Index("idx_questions_content_gin", "content", postgresql_using="gin"),
        # Индекс для сложности и публикации
        Index("idx_questions_difficulty_published", "difficulty", "is_published", "created_at"),
        Index("idx_questions_category", "category_id", "is_published", "created_at"),
        # Соседи в категории: «следующий/предыдущий вопрос» по (position, id)
        Index("idx_questions_category_position", "category_id", "position", "id"),
        # Индекс для компании
        Index("idx_questions_company", "company_id", "is_published", "created_at"),
        # Составной индекс для частых запросов по компании и категории
        Index(
            "idx_questions_company_category",
            "company_id",
            "category_id",
            "is_published",
            "difficulty",
        ),
    )


class QuestionCompany(Base):
    """Связь вопроса с компанией, где он встречался, и публичный источник."""

    __tablename__ = "question_companies"

    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    company_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("companies.id", ondelete="CASCADE"),
        primary_key=True,
        index=True,
    )
    source_url: Mapped[str | None] = mapped_column(
        String(1000),
        nullable=True,
        comment="Публичный источник, где вопрос связан с компанией",
    )
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    question: Mapped["Question"] = relationship(
        "Question", back_populates="company_links", lazy="raise"
    )
    company: Mapped["Company"] = relationship(
        "Company",
        lazy="raise",
    )

    @property
    def id(self) -> UUID:
        return self.company_id

    @property
    def name(self) -> str:
        return self.company.name

    @property
    def slug(self) -> str:
        return self.company.slug


class Answer(ContentManagedMixin, Base):
    """Модель ответа на вопрос."""

    __tablename__ = "answers"

    ############# Main fields #############
    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    question_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    content: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, nullable=False, default=list, comment="Блоки контента в структурированном формате"
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        index=True,
    )

    created_by: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
        comment="Кто создал запись (только для аудита; права на неё не даёт)",
    )

    ############# Relationships #############
    user: Mapped["User"] = relationship(
        "User",
        back_populates="answers",
        foreign_keys="Answer.created_by",
        lazy="raise",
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

    ############# Validations #############
    @validates("content")
    def validate_content_blocks(self, key, contents):
        """Валидация блоков контента ответа."""
        from app.validators import validate_content_structure

        return validate_content_structure(contents)

    # Relationships
    question: Mapped["Question"] = relationship("Question", back_populates="answers", lazy="raise")


class Category(ContentManagedMixin, Base):
    """Модель категории вопросов."""

    __tablename__ = "categories"

    ############ Main fields #############
    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
        comment="Название категории",
    )
    description: Mapped[str] = mapped_column(
        TEXT,
        nullable=True,
        comment="Описание категории",
    )
    slug: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
        index=True,
        comment="Уникальный слаг категории",
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        index=True,
        comment="Активна ли категория",
    )

    questions: Mapped[list[Question]] = relationship(
        "Question",
        back_populates="category",
        cascade="none, delete-orphan",  # Опционально: удалять вопросы при удалении категории
        lazy="raise",
    )


# ПРИГОДИТСЯ ПОТОМ ДЛЯ ПОДКАТЕГОРИЙ
# class QuestionCategory(Base):
#     """Модель связи между вопросами и категориями."""

#     __tablename__ = "question_categories"

#     ############# Main fields #############
#     question_id: Mapped[uuid4] = mapped_column(
#         UUID,
#         ForeignKey("questions.id", ondelete="CASCADE"),
#         primary_key=True,
#         index=True,
#     )
#     category_id: Mapped[uuid4] = mapped_column(
#         UUID,
#         ForeignKey("categories.id", ondelete="CASCADE"),
#         primary_key=True,
#         index=True,
#     )

#     ############## Time metadata #############
#     created_at: Mapped[datetime] = mapped_column(
#         TIMESTAMP(timezone=True),
#         server_default=func.now(),
#         nullable=False
#     )

#     __table_args__ = (
#         # Индекс для быстрого поиска вопросов по категории
#         Index(
#             'idx_category_questions',
#             'category_id',
#             'created_at'
#         ),
#     )


class Roadmap(ContentManagedMixin, Base):
    """Модель дорожной карты профессии."""

    __tablename__ = "roadmaps"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    title: Mapped[str] = mapped_column(
        String(255), nullable=False, index=True, comment="Название дорожной карты"
    )
    slug: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True,
        comment="Уникальный слаг дорожной карты",
    )
    profession: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        index=True,
        comment="Профессия/специальность (например: Backend Developer)",
    )
    description: Mapped[str | None] = mapped_column(
        TEXT, nullable=True, comment="Описание дорожной карты"
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, index=True, comment="Активна ли дорожная карта"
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

    ############# Relationships #############
    roadmap_items: Mapped[list["RoadmapItem"]] = relationship(
        "RoadmapItem", back_populates="roadmap", cascade="all, delete-orphan", lazy="raise"
    )

    __table_args__ = (Index("idx_roadmaps_profession_active", "profession", "is_active"),)


class RoadmapItem(ContentManagedMixin, Base):
    """Модель элемента дорожной карты (связь категория-вопросы)."""

    __tablename__ = "roadmap_items"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    roadmap_id: Mapped[UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("roadmaps.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
        comment="ID дорожной карты",
    )
    category_id: Mapped[UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("categories.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
        comment="ID категории; пусто у шага-ссылки без вопросов",
    )
    # Может содержать выбранные вопросы из категории (JSON array с ID)
    question_ids: Mapped[list[str] | None] = mapped_column(
        JSONB,
        nullable=True,
        default=list,
        comment="Список ID вопросов из этой категории (если пусто - все вопросы)",
    )
    order: Mapped[int] = mapped_column(
        nullable=False, default=0, comment="Порядок элемента в дорожной карте"
    )
    title: Mapped[str | None] = mapped_column(
        String(200),
        nullable=True,
        comment="Название шага; если пусто, показывается название категории",
    )
    link: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
        comment="Раздел приложения, куда ведёт шаг (например /system-design/ch7)",
    )
    about: Mapped[str | None] = mapped_column(
        TEXT, nullable=True, comment="Короткое пояснение к шагу: что разобрать"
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

    ############# Relationships #############
    roadmap: Mapped["Roadmap"] = relationship(
        "Roadmap", back_populates="roadmap_items", lazy="raise"
    )
    category: Mapped["Category"] = relationship("Category", lazy="raise")

    __table_args__ = (Index("idx_roadmap_items_roadmap_order", "roadmap_id", "order"),)


class ContentImport(Base):
    """Журнал импортов контента: когда, с какого коммита, что изменилось."""

    __tablename__ = "content_imports"

    id: Mapped[UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    created_at: Mapped[datetime] = mapped_column(
        TIMESTAMP(timezone=True), server_default=func.now(), nullable=False, index=True
    )
    git_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    stats: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
