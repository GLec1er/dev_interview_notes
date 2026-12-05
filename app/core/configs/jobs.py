"""Сбор вакансий: сервис jobs-worker (app/scripts/jobs_worker.py)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class JobsSettings(BaseSettings):
    # Плановый сбор раз в столько часов; по кнопке из админки — в течение минуты
    collect_interval_hours: float = Field(default=12, gt=0, alias="JOBS_COLLECT_INTERVAL_HOURS")
    collect_workers: int = Field(default=8, ge=1, le=16, alias="JOBS_COLLECT_WORKERS")
    worker_poll_seconds: int = Field(default=60, ge=5, alias="JOBS_WORKER_POLL_SECONDS")
    # Запуск в running дольше этого срока (упал контейнер) считается неудачным
    run_timeout_minutes: int = Field(default=120, ge=10, alias="JOBS_RUN_TIMEOUT_MINUTES")
    schedule_enabled: bool = Field(default=True, alias="JOBS_SCHEDULE_ENABLED")

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )


@lru_cache
def get_jobs_settings() -> JobsSettings:
    return JobsSettings()
