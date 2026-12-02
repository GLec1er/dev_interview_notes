from datetime import datetime
from typing import List, Optional, Dict, Any, Literal
from uuid import UUID
from pydantic import BaseModel, Field, model_validator

from app.db.models.question import DifficultyQuestionLevel, Question
from app.schemas.base import SortMixin
from app.schemas.answer import AnswerResponse


class QuestionCompanyResponse(BaseModel):
    """Компания, на собеседовании в которой встречался вопрос."""
    id: UUID
    name: str
    slug: str
    source_url: Optional[str] = None

    class Config:
        from_attributes = True


class QuestionCategoryBrief(BaseModel):
    id: UUID
    name: str
    slug: str

    class Config:
        from_attributes = True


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
    content: List[Dict[str, Any]] = Field(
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
    user_id: Optional[UUID] = Field(
        None,
        description="ID пользователя, создавшего вопрос",
    )
    company_id: Optional[UUID] = Field(
        None,
        description="Устарело: используйте company_ids",
    )
    company_ids: List[UUID] = Field(
        default_factory=list,
        description="ID компаний, на собеседованиях которых встречался вопрос",
    )

    class Config:
        from_attributes = True


class QuestionResponse(BaseModel):
    """Схема для ответа с вопросом."""
    id: UUID
    title: str
    slug: str
    content: List[Dict[str, Any]]
    difficulty: DifficultyQuestionLevel
    is_published: bool
    category_id: UUID
    created_at: Optional[datetime] = None
    updated_at: datetime
    user_id: UUID | None = None
    company_id: UUID | None = None
    companies: List[QuestionCompanyResponse] = Field(
        default_factory=list,
        validation_alias="company_links",
    )
    category: Optional[QuestionCategoryBrief] = None
    answers: Optional[List[AnswerResponse]] = None

    @model_validator(mode="after")
    def _first_company_as_company_id(self):
        # Старые клиенты читают одиночный company_id.
        if self.companies:
            self.company_id = self.companies[0].id
        return self

    class Config:
        from_attributes = True
        populate_by_name = True


class QuestionListResponse(BaseModel):
    items: List[QuestionResponse]
    total: int


class QuestionUpdate(BaseModel):
    """Схема для обновления вопроса."""
    title: Optional[str] = Field(None, min_length=1, max_length=500)
    slug: Optional[str] = Field(None, min_length=1, max_length=255)
    content: Optional[List[Dict[str, Any]]] = None
    difficulty: Optional[DifficultyQuestionLevel] = None
    is_published: Optional[bool] = None
    category_id: UUID
    user_id: Optional[UUID] = Field(
        None,
        description="ID пользователя, создавшего вопрос",
    )
    company_id: Optional[UUID] = Field(
        None,
        description="Устарело: используйте company_ids",
    )
    company_ids: Optional[List[UUID]] = Field(
        None,
        description="ID компаний; пустой список отвязывает все компании",
    )

    class Config:
        from_attributes = True


class QuestionUpdateResponse(BaseModel):
    """Схема для ответа с вопросом."""
    id: UUID
    title: str
    slug: str
    content: List[Dict[str, Any]]
    difficulty: DifficultyQuestionLevel
    is_published: bool
    category_id: UUID

    class Config:
        from_attributes = True


class QuestionDetailResponse(QuestionResponse):
    """Детальная схема вопроса с ответами."""
    answers: List[AnswerResponse] = []


# ============== Additional Schemas for Pagination and Sorting and Filtering ==============
    

class QuestionFilterParams(BaseModel):
    """Параметры фильтрации вопросов."""
    is_published: Optional[bool] = None
    difficulty: Optional[DifficultyQuestionLevel] = None
    category_id: Optional[UUID] = None
    company_id: Optional[UUID] = None

    # доп.фильтры
    is_completed: Optional[bool] = None
    exclude_inactive_categories: Optional[bool] = None
    
    def get_filters(self) -> Dict[str, Any]:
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

        if self.is_completed is not None:
            filters["is_completed"] = self.is_completed

        if self.exclude_inactive_categories is not None:
            filters["exclude_inactive_categories"] = self.exclude_inactive_categories

        return filters
    

class QuestionSortParams(SortMixin):
    """Параметры сортировки вопросов."""
    sort_by: Literal["created_at", "updated_at", "title", "difficulty"] = Field(
        "created_at", 
        description="Поле для сортировки",
    )
    
    @property
    def model(self):
        """Ссылка на модель вопроса."""
        return Question
