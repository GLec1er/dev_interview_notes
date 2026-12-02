from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class CategoryBase(BaseModel):
    """Базовая схема категории."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Название категории",
    )
    description: str | None = Field(
        None,
        description="Описание категории",
    )
    slug: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Уникальный слаг категории",
    )
    is_active: bool = Field(
        default=True,
        description="Активна ли категория",
    )

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str) -> str:
        """Валидация слага."""
        if not v.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Слаг может содержать только буквы, цифры, дефисы и подчеркивания")
        return v.lower()


class CategoryCreate(CategoryBase):
    """Схема для создания категории."""

    pass


class CategoryUpdate(BaseModel):
    """Схема для обновления категории."""

    name: str | None = Field(None, min_length=1, max_length=100, description="Название категории")
    description: str | None = Field(None, description="Описание категории")
    slug: str | None = Field(
        None, min_length=1, max_length=100, description="Уникальный слаг категории"
    )
    is_active: bool | None = Field(None, description="Активна ли категория")

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str | None) -> str | None:
        """Валидация слага."""
        if v is None:
            return v
        if not v.replace("-", "").replace("_", "").isalnum():
            raise ValueError("Слаг может содержать только буквы, цифры, дефисы и подчеркивания")
        return v.lower()


class CategoryResponse(CategoryBase):
    """Схема для ответа с категорией."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    question_count: int | None = Field(None, description="Количество вопросов в категории")

    model_config = ConfigDict(from_attributes=True)


class CategoryListResponse(BaseModel):
    """Схема для списка категорий."""

    items: list[CategoryResponse]
    total: int
