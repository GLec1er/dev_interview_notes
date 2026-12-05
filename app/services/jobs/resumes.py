"""Версии резюме пользователя. Хранится только текст; навыки пересчитываются при сохранении."""

import io
import logging
import re
from uuid import UUID

from pypdf import PdfReader
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, DomainValidationError, NotFoundError
from app.db.models.auth import User
from app.db.models.jobs import Resume
from app.schemas.jobs import ResumeCreate, ResumeUpdate
from app.services.jobs.skills import find_skills

logger = logging.getLogger(__name__)

MAX_RESUMES = 20
PDF_MAX_BYTES = 5 * 1024 * 1024
PDF_MAX_PAGES = 10
TEXT_LIMIT = 60_000


def pdf_text(data: bytes) -> tuple[str, int]:
    """Текст PDF-резюме и число страниц. Синхронно (разбор PDF — CPU): вызывать через to_thread."""
    if not data.startswith(b"%PDF-"):
        raise DomainValidationError("Это не PDF-файл")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise DomainValidationError("PDF защищён паролем — снимите защиту и загрузите снова")
        pages = len(reader.pages)
        if pages > PDF_MAX_PAGES:
            raise DomainValidationError(f"В резюме больше {PDF_MAX_PAGES} страниц")
        raw = "\n".join(page.extract_text() or "" for page in reader.pages)
    except DomainValidationError:
        raise
    except Exception as exc:  # noqa: BLE001 — pypdf бросает разные ошибки на битых файлах
        logger.info("resume pdf unreadable: %s", type(exc).__name__)
        raise DomainValidationError("Не удалось прочитать PDF") from exc
    lines = [re.sub(r"[ \t\u00a0]+", " ", line).strip() for line in raw.splitlines()]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()[:TEXT_LIMIT]
    if not text:
        raise DomainValidationError(
            "В PDF нет текстового слоя (похоже на скан) — вставьте текст резюме вручную"
        )
    return text, pages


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
