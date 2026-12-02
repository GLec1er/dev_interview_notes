"""Контроль доступа (RBAC) через зависимости FastAPI.

Роль — единственный источник прав. Иерархия: ADMIN ⊇ USER. Использование:

    @router.delete("/{id}", dependencies=[require_access(required_role=UserRole.ADMIN)])

Админские мутации (POST/PUT/PATCH/DELETE под ролью ADMIN) автоматически пишутся в
``admin_audit_log``; подробный diff сервис может положить в ``request.state.audit_diff``.
"""

from collections.abc import AsyncIterator
from enum import Enum

from fastapi import Depends, HTTPException, Request, status

from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import AdminAuditLog, User, UserRole
from app.services.auth import CurrentActiveUser

ROLE_LEVEL = {UserRole.USER: 1, UserRole.ADMIN: 2}
MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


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
    # /api/v1/<entity>/...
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
        Authorizer.check_access(current_user, required_role, required_permission, resource_type)
        yield current_user
        # Сюда управление приходит только если обработчик отработал без исключения
        if audited and request.method in MUTATING_METHODS:
            route = request.scope.get("route")
            path_template = getattr(route, "path", request.url.path)
            params = request.path_params
            session.add(
                AdminAuditLog(
                    actor_id=current_user.id,
                    actor_email=current_user.email,
                    action=f"{request.method} {path_template}",
                    entity=_entity_of(path_template),
                    entity_id=str(next(reversed(params.values()))) if params else None,
                    diff=getattr(request.state, "audit_diff", None),
                )
            )
            await session.flush()

    # метаданные для генерации документации (scripts/gen_api_docs.py)
    dependency.access_role = required_role  # type: ignore[attr-defined]
    return Depends(dependency, scope="function")


def require_role(role: UserRole):
    return require_access(required_role=role)
