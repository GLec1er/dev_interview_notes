"""Версии резюме пользователя. Хранится только текст; навыки пересчитываются при сохранении."""

from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.db.models.auth import User
from app.db.models.jobs import Resume
from app.schemas.jobs import ResumeCreate, ResumeUpdate
from app.services.jobs.skills import find_skills

MAX_RESUMES = 20


async def list_resumes(session: AsyncSession, user: User) -> list[Resume]:
    return list(
        (
            await session.scalars(
                select(Resume)
                .where(Resume.user_id == user.id)
                .order_by(Resume.is_primary.desc(), Resume.updated_at.desc())
            )
        ).all()
    )


async def _own(session: AsyncSession, user: User, resume_id: UUID) -> Resume:
    resume = await session.get(Resume, resume_id)
    if resume is None or resume.user_id != user.id:
        raise NotFoundError("Резюме не найдено")
    return resume


async def _make_primary(session: AsyncSession, user: User, resume: Resume) -> None:
    # Сначала снимаем отметку с остальных: частичный уникальный индекс не даст двух основных
    await session.execute(
        update(Resume)
        .where(Resume.user_id == user.id, Resume.id != resume.id, Resume.is_primary.is_(True))
        .values(is_primary=False)
    )
    resume.is_primary = True


async def create_resume(session: AsyncSession, user: User, data: ResumeCreate) -> Resume:
    count = await session.scalar(
        select(func.count()).select_from(Resume).where(Resume.user_id == user.id)
    )
    if (count or 0) >= MAX_RESUMES:
        raise ConflictError(f"Можно хранить до {MAX_RESUMES} версий резюме")
    resume = Resume(
        user_id=user.id,
        title=data.title,
        text=data.text,
        skills=find_skills(data.text),
        is_primary=False,
    )
    session.add(resume)
    await session.flush()
    if data.is_primary or not count:
        await _make_primary(session, user, resume)
    await session.flush()
    await session.refresh(resume)
    return resume


async def update_resume(
    session: AsyncSession, user: User, resume_id: UUID, data: ResumeUpdate
) -> Resume:
    resume = await _own(session, user, resume_id)
    if data.title is not None:
        resume.title = data.title.strip() or resume.title
    if data.text is not None and data.text.strip():
        resume.text = data.text.strip()
        resume.skills = find_skills(resume.text)
    if data.is_primary:
        await _make_primary(session, user, resume)
    await session.flush()
    await session.refresh(resume)
    return resume


async def delete_resume(session: AsyncSession, user: User, resume_id: UUID) -> None:
    resume = await _own(session, user, resume_id)
    was_primary = resume.is_primary
    await session.delete(resume)
    await session.flush()
    if was_primary:
        newest = await session.scalar(
            select(Resume)
            .where(Resume.user_id == user.id)
            .order_by(Resume.updated_at.desc())
            .limit(1)
        )
        if newest is not None:
            newest.is_primary = True
            await session.flush()
