"""Сервис публичной витрины (главная страница)."""

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.question import Category, Company, Question, QuestionCompany

# 12 делится на 2, 3, 4 и 6 — на главной ряды компаний заполняются без хвостов.
HOME_COMPANIES_LIMIT = 12


class HomeService:
    def __init__(self, session: AsyncSession):
        self.session = session

    @classmethod
    def from_session(cls, session: AsyncSession) -> "HomeService":
        return cls(session)

    async def get_home(self) -> dict:
        session = self.session

        questions_count = await session.scalar(
            select(func.count()).select_from(Question).where(Question.is_published.is_(True))
        )
        companies_count = await session.scalar(
            select(func.count()).select_from(Company).where(Company.is_active.is_(True))
        )
        counts = (
            select(
                QuestionCompany.company_id.label("company_id"),
                func.count(QuestionCompany.question_id).label("questions_count"),
            )
            .join(Question, Question.id == QuestionCompany.question_id)
            .where(Question.is_published.is_(True))
            .group_by(QuestionCompany.company_id)
            .subquery()
        )
        companies_with_questions_count = await session.scalar(
            select(func.count())
            .select_from(Company)
            .join(counts, counts.c.company_id == Company.id)
            .where(Company.is_active.is_(True))
        )
        rows = (
            (
                await session.execute(
                    select(
                        Company.id,
                        Company.slug,
                        Company.name,
                        Company.logo_url,
                        counts.c.questions_count,
                    )
                    .join(counts, counts.c.company_id == Company.id)
                    .where(Company.is_active.is_(True))
                    .order_by(counts.c.questions_count.desc(), Company.name.asc(), Company.id.asc())
                    .limit(HOME_COMPANIES_LIMIT)
                )
            )
            .mappings()
            .all()
        )
        categories = (
            (
                await session.execute(
                    select(
                        Category.slug,
                        Category.name,
                        func.count(Question.id).label("questions_count"),
                    )
                    .outerjoin(
                        Question,
                        (Question.category_id == Category.id) & Question.is_published.is_(True),
                    )
                    .where(Category.is_active.is_(True))
                    .group_by(Category.id, Category.slug, Category.name)
                    .order_by(
                        func.count(Question.id).desc(), Category.name.asc(), Category.id.asc()
                    )
                )
            )
            .mappings()
            .all()
        )
        return {
            "stats": {
                "questions_count": questions_count,
                "companies_count": companies_count,
                "companies_with_questions_count": companies_with_questions_count,
            },
            "categories": categories,
            "companies": rows,
        }
