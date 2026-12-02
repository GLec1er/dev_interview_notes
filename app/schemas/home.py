"""Публичные данные главной страницы."""

from uuid import UUID

from pydantic import BaseModel


class HomeStats(BaseModel):
    questions_count: int
    companies_count: int
    companies_with_questions_count: int


class HomeCategory(BaseModel):
    slug: str
    name: str
    questions_count: int


class HomeCompany(BaseModel):
    id: UUID
    slug: str
    name: str
    logo_url: str | None
    questions_count: int


class HomeResponse(BaseModel):
    stats: HomeStats
    categories: list[HomeCategory]
    companies: list[HomeCompany]
