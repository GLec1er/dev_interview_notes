"""Schemas для работы с roadmaps."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class RoadmapItemCreate(BaseModel):
    """Схема для создания элемента roadmap."""

    question_ids: list[str] = Field(..., description="Список ID вопросов")
    order: int = Field(default=1, description="Порядок элемента")
    category_id: UUID | None = Field(None, description="ID категории (опционально)")
    title: str | None = Field(None, max_length=200, description="Название шага")


class RoadmapItemUpdate(BaseModel):
    """Схема для обновления элемента roadmap."""

    category_id: UUID | None = Field(None, description="ID категории")
    question_ids: list[str] | None = Field(None, description="Список ID вопросов")
    order: int | None = Field(None, description="Порядок элемента")
    title: str | None = Field(None, max_length=200, description="Название шага")


class RoadmapItemResponse(BaseModel):
    """Схема ответа для элемента roadmap."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    roadmap_id: UUID
    category_id: UUID | None
    question_ids: list[str] | None
    order: int
    title: str | None = None
    link: str | None = Field(None, description="Раздел приложения, куда ведёт шаг")
    about: str | None = Field(None, description="Пояснение к шагу")
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoadmapCreate(BaseModel):
    """Схема для создания roadmap."""

    title: str = Field(..., min_length=1, max_length=255, description="Название дорожной карты")
    profession: str = Field(
        ..., min_length=1, max_length=100, description="Профессия/специальность"
    )
    description: str | None = Field(None, max_length=5000, description="Описание дорожной карты")
    roadmap_items: list[RoadmapItemCreate] = Field(
        default_factory=list, description="Элементы дорожной карты"
    )


class RoadmapUpdate(BaseModel):
    """Схема для обновления roadmap."""

    title: str | None = Field(None, min_length=1, max_length=255, description="Название")
    profession: str | None = Field(None, min_length=1, max_length=100, description="Профессия")
    description: str | None = Field(None, description="Описание")
    is_active: bool | None = Field(None, description="Активна ли дорожная карта")


class RoadmapResponse(BaseModel):
    """Полный ответ для roadmap."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    title: str
    slug: str
    profession: str
    description: str | None
    is_active: bool
    roadmap_items: list[RoadmapItemResponse] = []
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoadmapListResponse(BaseModel):
    """Ответ с списком roadmaps."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    title: str
    slug: str
    profession: str
    description: str | None
    is_active: bool
    items_count: int = 0
    steps_count: int | None = None
    questions_count: int | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoadmapLinkMarkRequest(BaseModel):
    """Ручная отметка шага-ссылки роадмапа."""

    link: str = Field(
        ..., max_length=255, pattern=r"^/[a-z0-9][a-z0-9/_-]*$", description="Ссылка шага"
    )
    done: bool = Field(..., description="true — отметить пройденным, false — снять отметку")


class RoadmapLinkMarkResponse(BaseModel):
    link: str
    done: bool
