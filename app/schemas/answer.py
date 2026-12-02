from datetime import datetime
from typing import Dict, Any, List, Optional, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from app.db.models.question import Answer
from app.schemas.base import SortMixin


class AnswerCreate(BaseModel):
    """Схема для создания ответа."""
    content: List[Dict[str, Any]] = Field(
        ..., 
        description="Блоки контента ответа",
    )
    is_published: bool = Field(
        False, 
        description="Опубликован ли ответ",
    )

    class Config:
        from_attributes = True


class AnswerUpdate(BaseModel):
    """Схема для обновления ответа."""
    content: Optional[List[Dict[str, Any]]] = None
    is_published: bool = Field(
        False, 
        description="Опубликован ли ответ",
    )

    class Config:
        from_attributes = True


class AnswerUpdateResponse(BaseModel):
    """Схема для ответа с ответом."""
    id: UUID
    question_id: UUID
    content: List[Dict[str, Any]]

    class Config:
        from_attributes = True


class AnswerResponse(BaseModel):
    """Схема для ответа с ответом."""
    id: UUID
    question_id: UUID
    content: List[Dict[str, Any]]
    updated_at: datetime
    is_published: bool = Field(
        False, 
        description="Опубликован ли ответ",
    )

    class Config:
        from_attributes = True


# ============== Additional Schemas for Pagination and Sorting and Filtering ==============
    

class AnswerFilterParams(BaseModel):
    """Параметры фильтрации ответов."""
    is_published: Optional[bool] = None
    
    def get_filters(self) -> Dict[str, Any]:
        """Получить словарь фильтров для SQLAlchemy."""
        filters = {}
        
        if self.is_published is not None:
            filters["is_published"] = self.is_published

        return filters
    

class AnswerSortParams(SortMixin):
    """Параметры сортировки ответов."""
    sort_by: Literal["created_at", "updated_at"] = Field(
        "created_at", 
        description="Поле для сортировки",
    )
    
    @property
    def model(self):
        """Ссылка на модель вопроса."""
        return Answer
