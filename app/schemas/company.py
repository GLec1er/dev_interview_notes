"""Schemas для работы с компаниями."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.db.models.question import LevelCompanyInterview
from app.schemas.question import QuestionListItem, QuestionListItemWithContent


class CompanyBase(BaseModel):
    """Базовая схема компании."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=200,
        description="Название компании",
    )
    level: LevelCompanyInterview | None = Field(None, description="Уровень интервью")
    slug: str = Field(
        ...,
        min_length=1,
        max_length=255,
        description="Уникальный слаг компании",
    )
    description: str | None = Field(
        None,
        description="Описание компании",
    )
    logo_url: str | None = Field(
        None,
        max_length=500,
        description="URL логотипа компании",
    )
    is_active: bool = Field(
        default=True,
        description="Активна ли компания",
    )

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str) -> str:
        """Валидация слага."""
        if not v.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Слаг может содержать только буквы, цифры, дефисы и подчеркивания")
        return v.lower()


class CompanyCreate(CompanyBase):
    """Схема для создания компании."""

    pass


class CompanyUpdate(BaseModel):
    """Схема для обновления компании."""

    name: str | None = Field(None, min_length=1, max_length=200, description="Название компании")
    slug: str | None = Field(
        None, min_length=1, max_length=255, description="Уникальный слаг компании"
    )
    description: str | None = Field(None, description="Описание компании")
    logo_url: str | None = Field(None, max_length=500, description="URL логотипа компании")
    is_active: bool | None = Field(None, description="Активна ли компания")

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str | None) -> str | None:
        """Валидация слага."""
        if v is not None and not v.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Слаг может содержать только буквы, цифры, дефисы и подчеркивания")
        return v.lower() if v else v

    model_config = ConfigDict(from_attributes=True)


class CompanyResponse(CompanyBase):
    """Схема для ответа с компанией."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CompanyWithQuestionsResponse(CompanyResponse):
    """Схема компании с количеством вопросов."""

    questions_count: int = 0
    completed_questions_count: int = 0

    model_config = ConfigDict(from_attributes=True)


class CompanyQuestionsResponse(BaseModel):
    """Страница вопросов компании (публикуемые вопросы и ответы)."""

    items: list[QuestionListItemWithContent | QuestionListItem]
    total: int
    page: int
    page_size: int


class CompanyListResponse(BaseModel):
    """Схема для списка компаний."""

    total: int
    page: int
    page_size: int
    items: list[CompanyWithQuestionsResponse]
