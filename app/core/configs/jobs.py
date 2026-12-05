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
    # Идущий сбор отмечается в базе каждые несколько секунд; молчит дольше — воркер умер
    run_heartbeat_minutes: int = Field(default=10, ge=2, alias="JOBS_RUN_HEARTBEAT_MINUTES")
    # После стольких ошибок подряд «постоянного» типа (403, 404, сертификат…) источник
    # выключается, его вакансии остаются. 0 — не выключать
    auto_disable_after: int = Field(default=6, ge=0, alias="JOBS_AUTO_DISABLE_AFTER")
    schedule_enabled: bool = Field(default=True, alias="JOBS_SCHEDULE_ENABLED")

    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", case_sensitive=False, extra="ignore"
    )


@lru_cache
def get_jobs_settings() -> JobsSettings:
    return JobsSettings()
