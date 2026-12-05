"""Прогресс глав System Design симулятора (/system-design)."""

from datetime import datetime
from typing import Annotated, Any

from fastapi import Path
from pydantic import BaseModel, Field

#: Глава симулятора: ch1…ch99 (папка simulator/chN, ключ sd-lab-chN в lab.js).
Chapter = Annotated[str, Path(pattern=r"^ch[1-9][0-9]?$", description="Глава: ch1…chN")]

#: Потолок сохранения в байтах JSON. Состояние главы — несколько КБ (ответы, карта, решения).
SD_STATE_MAX_BYTES = 64 * 1024


class SdProgressRequest(BaseModel):
    state: dict[str, Any] = Field(description="Состояние главы из lab.js, сервер его не разбирает")


class SdProgressResponse(BaseModel):
    chapter: str
    state: dict[str, Any] | None = Field(description="null — глава ещё не сохранялась")
    updated_at: datetime | None = None


class SdProgressItem(BaseModel):
    """Сводка по начатой главе для списка: шаг и сколько шагов пройдено (числа считает сама глава)."""

    chapter: str
    step: int = Field(description="Открытый шаг, с нуля")
    done: int = Field(description="Сколько шагов пройдено: state.done — число или {id шага: true}")
    updated_at: datetime


class SdProgressListResponse(BaseModel):
    items: list[SdProgressItem]
