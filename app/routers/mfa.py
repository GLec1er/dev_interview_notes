"""2FA (TOTP) текущего пользователя: статус, выпуск секрета, включение, выключение.

Включение и выключение отзывают все прочие сессии (token_version + 1); текущей сессии
сразу выдаются новые токены, чтобы она не разлогинилась.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, Response, status
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core import totp
from app.core.auth import security
from app.core.configs import settings
from app.db.database import SessionDep
from app.repositories.user import UserRepository
from app.schemas.security import MfaCodeRequest, MfaSetupResponse, MfaStatus
from app.services.auth import CurrentActiveUser, set_cookies
from app.services.security_events import RequestMeta, SecurityEventType, record_event

router = APIRouter(prefix=f"{settings.app.api_prefix}/auth/mfa", tags=["Authentication"])
limiter = Limiter(key_func=get_remote_address)


async def _reissue(response: Response, repo: UserRepository, user) -> None:
    version = await repo.revoke_sessions(user.id)
    tokens = security.create_tokens(user.id, version)
    await set_cookies(response, tokens.access_token, tokens.refresh_token)


@router.get("", response_model=MfaStatus, summary="Статус 2FA текущего пользователя")
async def mfa_status(current_user: CurrentActiveUser, session: SessionDep) -> MfaStatus:
    pending = (
        current_user.totp_enabled_at is None
        and await UserRepository(session).get_totp_secret(current_user.id) is not None
    )
    return MfaStatus(
        enabled=current_user.totp_enabled_at is not None,
        enabled_at=current_user.totp_enabled_at,
        pending=pending,
    )


@router.post("/setup", response_model=MfaSetupResponse, summary="Выпустить секрет 2FA")
@limiter.limit("10/minute")
async def mfa_setup(
    request: Request, current_user: CurrentActiveUser, session: SessionDep
) -> MfaSetupResponse:
    if current_user.totp_enabled_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="2FA уже включена")
    secret = totp.generate_secret()
    await UserRepository(session).set_totp(current_user.id, totp.encrypt_secret(secret), None)
    return MfaSetupResponse(
        secret=secret, otpauth_uri=totp.provisioning_uri(secret, current_user.email)
    )


@router.post("/enable", response_model=MfaStatus, summary="Подтвердить код и включить 2FA")
@limiter.limit("10/minute")
async def mfa_enable(
    request: Request,
    response: Response,
    body: MfaCodeRequest,
    current_user: CurrentActiveUser,
    session: SessionDep,
) -> MfaStatus:
    if current_user.totp_enabled_at is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="2FA уже включена")
    repo = UserRepository(session)
    secret = totp.decrypt_secret(await repo.get_totp_secret(current_user.id))
    if secret is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Сначала получите секрет")
    step = totp.verify(secret, body.code)
    if step is None:
        await record_event(
            SecurityEventType.MFA_FAILED,
            RequestMeta.from_request(request),
            user_id=current_user.id,
            email=current_user.email,
            details={"stage": "enable"},
        )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Неверный код")
    now = datetime.now(timezone.utc)
    await repo.set_totp(current_user.id, totp.encrypt_secret(secret), now)
    await repo.set_totp_last_step(current_user.id, step)
    await _reissue(response, repo, current_user)
    await record_event(
        SecurityEventType.MFA_ENABLED,
        RequestMeta.from_request(request),
        user_id=current_user.id,
        email=current_user.email,
    )
    return MfaStatus(enabled=True, enabled_at=now, pending=False)


@router.post("/disable", response_model=MfaStatus, summary="Выключить 2FA (нужен текущий код)")
@limiter.limit("10/minute")
async def mfa_disable(
    request: Request,
    response: Response,
    body: MfaCodeRequest,
    current_user: CurrentActiveUser,
    session: SessionDep,
) -> MfaStatus:
    if current_user.totp_enabled_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, detail="2FA не включена")
    repo = UserRepository(session)
    secret = totp.decrypt_secret(await repo.get_totp_secret(current_user.id))
    step = totp.verify(secret, body.code, current_user.totp_last_step) if secret else None
    if step is None:
        await record_event(
            SecurityEventType.MFA_FAILED,
            RequestMeta.from_request(request),
            user_id=current_user.id,
            email=current_user.email,
            details={"stage": "disable"},
        )
        raise HTTPException(status.HTTP_400_BAD_REQUEST, detail="Неверный код")
    await repo.set_totp(current_user.id, None, None)
    await _reissue(response, repo, current_user)
    await record_event(
        SecurityEventType.MFA_DISABLED,
        RequestMeta.from_request(request),
        user_id=current_user.id,
        email=current_user.email,
    )
    return MfaStatus(enabled=False, enabled_at=None, pending=False)
