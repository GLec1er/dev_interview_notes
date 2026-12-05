"""Контроль доступа (RBAC) через зависимости FastAPI.

Роль — единственный источник прав. Иерархия: ADMIN ⊇ USER. Использование:

    @router.delete("/{id}", dependencies=[require_access(required_role=UserRole.ADMIN)])

Админские мутации (POST/PUT/PATCH/DELETE под ролью ADMIN) автоматически пишутся в
``admin_audit_log``; подробный diff сервис может положить в ``request.state.audit_diff``.
"""

import json
from collections.abc import AsyncIterator
from enum import Enum
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import event, inspect
from sqlalchemy.orm import Session

from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import AdminAuditLog, User, UserRole
from app.services.auth import CurrentActiveUser
from app.services.security_events import RequestMeta, SecurityEventType, record_event

ROLE_LEVEL = {UserRole.USER: 1, UserRole.ADMIN: 2}
MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

SECRET_COLUMN_MARKERS = ("password", "hash", "token", "secret", "api_key")
MAX_AUDIT_VALUE_CHARS = 2000
AUDIT_NEW_KEY = "audit_new"


def _audit_value(value: Any) -> Any:
    if isinstance(value, Enum):
        value = value.value
    if value is None or isinstance(value, bool | int | float | str):
        return value
    if isinstance(value, list | dict):
        if len(json.dumps(value, default=str, ensure_ascii=False)) > MAX_AUDIT_VALUE_CHARS:
            return "<omitted: too large>"
        return json.loads(json.dumps(value, default=str))
    return str(value)


def _snapshot(obj: Any) -> tuple[str | None, dict[str, Any]]:
    """id и поля созданной сущности без секретов, хешей и токенов."""
    mapper = inspect(obj).mapper
    fields = {
        col.key: _audit_value(getattr(obj, col.key, None))
        for col in mapper.column_attrs
        if not any(m in col.key.lower() for m in SECRET_COLUMN_MARKERS)
    }
    pk = fields.get("id")
    return (str(pk) if pk is not None else None), fields


@event.listens_for(Session, "after_flush")
def _collect_created(session: Session, _ctx: Any) -> None:
    """Запоминает созданные в запросе строки: нужны аудиту POST (id и поля новой сущности)."""
    for obj in session.new:
        if isinstance(obj, AdminAuditLog):
            continue
        session.info.setdefault(AUDIT_NEW_KEY, []).append(_snapshot(obj))


class Permission(str, Enum):
    """Разрешения (permissions)."""

    CREATE = "create"
    READ = "read"
    UPDATE = "update"
    DELETE = "delete"
    ADMIN = "admin"


class ResourceType(str, Enum):
    """Типы ресурсов."""

    USER = "user"
    QUESTION = "question"
    ANSWER = "answer"
    ADMIN_PANEL = "admin_panel"
    CATEGORY = "category"
    COMPANY = "company"
    ROADMAP = "roadmap"


class Authorizer:
    """Проверки роли и разрешений."""

    # Матрица разрешений: роль -> ресурс -> разрешения. ADMIN проходит все проверки.
    ROLE_PERMISSIONS = {
        UserRole.USER: {
            ResourceType.QUESTION: [Permission.READ],
            ResourceType.ANSWER: [Permission.READ],
            ResourceType.USER: [Permission.READ, Permission.UPDATE],
            ResourceType.CATEGORY: [Permission.READ],
            ResourceType.COMPANY: [Permission.READ],
            ResourceType.ROADMAP: [Permission.READ],
        },
    }

    @staticmethod
    def has_role(user: User, required_role: UserRole) -> bool:
        """Иерархия: роль пользователя не ниже требуемой."""
        return ROLE_LEVEL[user.role] >= ROLE_LEVEL[required_role]

    @staticmethod
    def check_role(user: User, required_role: UserRole) -> None:
        if not Authorizer.has_role(user, required_role):
            log.warning(f"🚫 Доступ запрещён: у {user.email} нет роли {required_role}")
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail=f"Required role: {required_role}"
            )

    @staticmethod
    def check_permission(user: User, permission: Permission, resource_type: ResourceType) -> None:
        if user.role == UserRole.ADMIN:
            return
        allowed = Authorizer.ROLE_PERMISSIONS.get(user.role, {}).get(resource_type, [])
        if permission not in allowed:
            log.warning(
                f"🚫 Доступ запрещён: у {user.email} нет разрешения {permission} на {resource_type}"
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: {permission} on {resource_type}",
            )

    @staticmethod
    def check_access(
        user: User,
        required_role: UserRole | None = None,
        required_permission: Permission | None = None,
        resource_type: ResourceType | None = None,
    ) -> None:
        """Комбинированная проверка (AND): роль и разрешение. Админ проходит всё."""
        if user.role == UserRole.ADMIN:
            return
        if required_role:
            Authorizer.check_role(user, required_role)
        if required_permission and resource_type:
            Authorizer.check_permission(user, required_permission, resource_type)


authorizer = Authorizer()


def _entity_of(path: str) -> str:
    parts = [p for p in path.strip("/").split("/") if p]
    # /api/v1/<entity>/...; для /api/v1/admin/<entity>/... — следующий сегмент
    if len(parts) > 3 and parts[2] == "admin":
        return parts[3]
    return parts[2] if len(parts) > 2 else (parts[-1] if parts else "unknown")


def require_access(
    required_role: UserRole | None = None,
    required_permission: Permission | None = None,
    resource_type: ResourceType | None = None,
):
    """Фабрика зависимости: проверка прав + аудит админских мутаций."""

    audited = required_role == UserRole.ADMIN

    async def dependency(
        request: Request, current_user: CurrentActiveUser, session: SessionDep
    ) -> AsyncIterator[User]:
        try:
            Authorizer.check_access(current_user, required_role, required_permission, resource_type)
        except HTTPException:
            if audited:
                # попытка обычного пользователя зайти в админское API
                await record_event(
                    SecurityEventType.ADMIN_ACCESS_DENIED,
                    RequestMeta.from_request(request),
                    user_id=current_user.id,
                    email=current_user.email,
                    details={"method": request.method, "path": request.url.path},
                )
            raise
        yield current_user
        # Сюда управление приходит только если обработчик отработал без исключения
        if audited and request.method in MUTATING_METHODS:
            route = request.scope.get("route")
            path_template = getattr(route, "path", request.url.path)
            params = request.path_params
            entity_id = str(next(reversed(params.values()))) if params else None
            diff = getattr(request.state, "audit_diff", None)
            created = session.info.pop(AUDIT_NEW_KEY, [])
            if request.method == "POST" and not params and created:
                # создание: первая добавленная строка — сама сущность, остальные её дочерние
                created_id, created_fields = created[0]
                entity_id = created_id
                if diff is None:
                    diff = {"created": created_fields}
            meta = RequestMeta.from_request(request)
            session.add(
                AdminAuditLog(
                    actor_id=current_user.id,
                    actor_email=current_user.email,
                    action=f"{request.method} {path_template}",
                    entity=_entity_of(path_template),
                    entity_id=entity_id,
                    diff=diff,
                    ip=meta.ip,
                    user_agent=meta.user_agent,
                    request_id=meta.request_id,
                )
            )
            await session.flush()

    # метаданные для генерации документации (scripts/gen_api_docs.py)
    dependency.access_role = required_role  # type: ignore[attr-defined]
    return Depends(dependency, scope="function")


def require_role(role: UserRole):
    return require_access(required_role=role)
