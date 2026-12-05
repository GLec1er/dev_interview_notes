from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.db.models.question import DifficultyQuestionLevel, Question
from app.schemas.answer import AnswerResponse
from app.schemas.base import SortMixin


class QuestionCompanyResponse(BaseModel):
    """Компания, на собеседовании в которой встречался вопрос."""

    id: UUID
    name: str
    slug: str
    source_url: str | None = None

    model_config = ConfigDict(from_attributes=True)


class QuestionCategoryBrief(BaseModel):
    id: UUID
    name: str
    slug: str

    model_config = ConfigDict(from_attributes=True)


# ==================== Main Schemas ====================


class QuestionCreate(BaseModel):
    """Схема для создания вопроса."""

    title: str = Field(
        ...,
        min_length=1,
        max_length=500,
        description="Заголовок вопроса",
    )
    slug: str = Field(
        ...,
        min_length=1,
        max_length=255,
        description="Уникальный слаг",
    )
    content: list[dict[str, Any]] = Field(
        ...,
        description="Блоки контента",
    )
    difficulty: DifficultyQuestionLevel = Field(
        ...,
        description="Уровень сложности",
    )
    is_published: bool = Field(
        False,
        description="Опубликован ли вопрос",
    )
    category_id: UUID
    company_id: UUID | None = Field(
        None,
        description="Устарело: используйте company_ids",
    )
    company_ids: list[UUID] = Field(
        default_factory=list,
        description="ID компаний, на собеседованиях которых встречался вопрос",
    )

    model_config = ConfigDict(from_attributes=True)


class QuestionResponse(BaseModel):
    """Схема для ответа с вопросом."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    title: str
    slug: str
    content: list[dict[str, Any]]
    hints: list[str] = Field(
        default_factory=list, description="Подсказки перед эталоном: с чего зайти, план ответа"
    )
    difficulty: DifficultyQuestionLevel
    is_published: bool
    category_id: UUID
    created_at: datetime | None = None
    updated_at: datetime
    user_id: UUID | None = Field(
        None,
        validation_alias="created_by",
        description="Кто создал вопрос (только для аудита)",
    )
    company_id: UUID | None = None
    companies: list[QuestionCompanyResponse] = Field(
        default_factory=list,
        validation_alias="company_links",
    )
    category: QuestionCategoryBrief | None = None
    answers: list[AnswerResponse] | None = None

    @model_validator(mode="after")
    def _first_company_as_company_id(self):
        # Старые клиенты читают одиночный company_id.
        if self.companies:
            self.company_id = self.companies[0].id
        return self

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class QuestionListItem(BaseModel):
    """Лёгкий элемент списка: без content и answers (они приходят из карточки вопроса)."""

    source: str = Field("admin", description="content — запись из content/ (read-only в админке)")
    id: UUID
    title: str
    slug: str
    difficulty: DifficultyQuestionLevel
    is_published: bool
    category_id: UUID
    created_at: datetime | None = None
    updated_at: datetime
    user_id: UUID | None = Field(None, description="Кто создал вопрос (только для аудита)")
    company_id: UUID | None = None
    companies: list[QuestionCompanyResponse] = Field(default_factory=list)
    category: QuestionCategoryBrief | None = None

    @model_validator(mode="after")
    def _first_company_as_company_id(self):
        # Старые клиенты читают одиночный company_id.
        if self.companies:
            self.company_id = self.companies[0].id
        return self

    model_config = ConfigDict(from_attributes=True)


class QuestionListItemWithContent(QuestionListItem):
    """Элемент списка с блоками вопроса (``?include=content``, режим интервью)."""

    content: list[dict[str, Any]]
    hints: list[str] = Field(default_factory=list, description="Подсказки перед эталоном")


class DifficultyFacet(BaseModel):
    """Сколько вопросов каждой сложности подходит под все фильтры, кроме самой сложности."""

    easy: int = 0
    medium: int = 0
    hard: int = 0


class QuestionFacets(BaseModel):
    difficulty: DifficultyFacet


class QuestionListResponse(BaseModel):
    # Точный тип первым не нужен: pydantic выбирает член объединения по типу экземпляра
    items: list[QuestionListItemWithContent | QuestionListItem]
    total: int
    facets: QuestionFacets


class QuestionUpdate(BaseModel):
    """Схема для обновления вопроса."""

    title: str | None = Field(None, min_length=1, max_length=500)
    slug: str | None = Field(None, min_length=1, max_length=255)
    content: list[dict[str, Any]] | None = None
    difficulty: DifficultyQuestionLevel | None = None
    is_published: bool | None = None
    category_id: UUID
    company_id: UUID | None = Field(
        None,
        description="Устарело: используйте company_ids",
    )
    company_ids: list[UUID] | None = Field(
        None,
        description="ID компаний; пустой список отвязывает все компании",
    )

    model_config = ConfigDict(from_attributes=True)


class QuestionUpdateResponse(BaseModel):
    """Схема для ответа с вопросом."""

    id: UUID
    title: str
    slug: str
    content: list[dict[str, Any]]
    difficulty: DifficultyQuestionLevel
    is_published: bool
    category_id: UUID

    model_config = ConfigDict(from_attributes=True)


class QuestionDetailResponse(QuestionResponse):
    """Детальная схема вопроса с ответами."""

    answers: list[AnswerResponse] = []


class QuestionBySlugResponse(QuestionResponse):
    """Карточка вопроса: вопрос, ответы, категория и соседи по порядку внутри категории."""

    answers: list[AnswerResponse] = Field(default_factory=list)
    next_id: UUID | None = Field(None, description="Следующий вопрос категории (position, id)")
    next_slug: str | None = None
    prev_id: UUID | None = Field(None, description="Предыдущий вопрос категории (position, id)")
    prev_slug: str | None = None


# ============== Additional Schemas for Pagination and Sorting and Filtering ==============


class QuestionFilterParams(BaseModel):
    """Параметры фильтрации вопросов."""

    is_published: bool | None = None
    difficulty: DifficultyQuestionLevel | None = None
    category_id: UUID | None = None
    company_id: UUID | None = None
    q: str | None = Field(
        None, max_length=200, description="Поиск по подстроке в заголовке (без учёта регистра)"
    )

    # доп.фильтры
    is_completed: bool | None = None
    progress: Literal["new", "review", "passed", "due"] | None = Field(
        None,
        description=(
            "Степень знания: new — без отметки, review — частично или не прошёл, "
            "passed — прошёл, due — пора повторить (срок повторения наступил)"
        ),
    )
    exclude_inactive_categories: bool | None = None

    def get_filters(self) -> dict[str, Any]:
        """Получить словарь фильтров для SQLAlchemy."""
        filters = {}

        if self.is_published is not None:
            filters["is_published"] = self.is_published

        if self.difficulty is not None:
            filters["difficulty"] = self.difficulty.value

        if self.category_id is not None:
            filters["category_id"] = self.category_id

        if self.company_id is not None:
            filters["company_id"] = self.company_id

        if self.q is not None and self.q.strip():
            filters["q"] = self.q

        if self.is_completed is not None:
            filters["is_completed"] = self.is_completed

        if self.progress is not None:
            filters["progress"] = self.progress

        if self.exclude_inactive_categories is not None:
            filters["exclude_inactive_categories"] = self.exclude_inactive_categories

        return filters


class QuestionSortParams(SortMixin):
    """Параметры сортировки вопросов."""

    sort_by: Literal[
        "created_at", "updated_at", "title", "difficulty", "position", "is_published"
    ] = Field(
        "created_at",
        description=(
            "Поле для сортировки (position — порядок внутри темы, как у соседей вопроса; "
            "is_published — колонка «Статус» в админке)"
        ),
    )

    @property
    def model(self):
        """Ссылка на модель вопроса."""
        return Question
