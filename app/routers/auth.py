import asyncio
import time

from fastapi import (
    APIRouter,
    BackgroundTasks,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    status,
)
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.auth import security
from app.core.authorizer import (
    Permission,
    ResourceType,
    require_access,
)
from app.core.configs import settings
from app.core.loggers import log
from app.db.database import SessionDep
from app.db.models.auth import AVATAR_MAX_BYTES, UserRole
from app.repositories.user import UserRepository
from app.schemas.user import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    ResetPasswordRequest,
    UserBase,
    UserCreate,
    UserLogin,
    UserMe,
    UserUpdate,
)
from app.services.auth import CurrentActiveUser, set_cookies
from app.services.avatar import remove_avatar, save_avatar
from app.services.deps import AuthServiceDep
from app.services.security_events import RequestMeta, SecurityEventType, record_event
from app.services.user import MfaRequiredError

router = APIRouter(
    prefix=f"{settings.app.api_prefix}/auth",
    tags=["Authentication"],
)


limiter = Limiter(key_func=get_remote_address)


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=UserBase,
    summary="Регистрация нового пользователя",
    description="Создает новый аккаунт пользователя с валидацией данных",
)
@limiter.limit("5/minute")  # 5 попыток в минуту
async def register(
    user_data: UserCreate, session: SessionDep, request: Request, service: AuthServiceDep
):
    """
    Регистрация нового пользователя.
    """
    try:
        user = await service.register(user_data)
        # user_id не ставим: строка пользователя ещё не закоммичена (журнал пишет
        # отдельной транзакцией, FK не прошёл бы); id кладём в details
        await record_event(
            SecurityEventType.REGISTER,
            RequestMeta.from_request(request),
            email=user.email,
            details={"user_id": str(user.id)},
        )
        return user

    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при регистрации: {str(e)[:100]}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


@router.post(
    "/login",
    status_code=status.HTTP_200_OK,
    response_model=UserBase,
    summary="Аутентификация пользователя",
    description="Проверяет учетные данные и выдает токены доступа",
)
@limiter.limit("10/minute")  # 10 попыток в минуту
async def login(
    login_data: UserLogin,
    session: SessionDep,
    request: Request,
    response: Response,
    service: AuthServiceDep,
    background_tasks: BackgroundTasks,
):
    """
    Аутентификация пользователя. Если у аккаунта включена 2FA, а ``otp_code`` не передан,
    ответ 401 с ``detail = "mfa_required"`` (пароль верный, нужен код из приложения).
    """
    try:
        result = await service.login(
            login_data, RequestMeta.from_request(request), background_tasks
        )

        # Устанавливаем токены в HTTP-only cookies
        await set_cookies(
            response=response,
            access_token=result["tokens"].access_token,
            refresh_token=result["tokens"].refresh_token,
        )

        return result["user"]

    except MfaRequiredError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="mfa_required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except ValueError as e:
        log.warning(f"⚠️ Неудачная попытка входа: {str(e)[:50]}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(e),
            headers={"WWW-Authenticate": "Bearer"},
        )


@router.post(
    "/refresh",
    status_code=status.HTTP_200_OK,
    response_model=str,
    summary="Обновление access токена",
    description="Выдает новый access токен на основе refresh токена",
)
@limiter.limit("20/minute")  # 20 попыток в минуту
async def refresh_token(
    request: Request,
    session: SessionDep,
    response: Response,
):
    """
    Обновление access токена с помощью refresh токена.
    """
    # Получаем refresh token из куки
    refresh_token_value = request.cookies.get("refresh_token")

    if not refresh_token_value:
        log.warning("⚠️ Попытка обновления токена без refresh токена")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ошибка авторизации",
        )

    # Верифицируем refresh token
    payload = security.verify_token(
        refresh_token_value,
        is_refresh=True,
    )
    user_id = payload.get("sub")

    if not user_id:
        log.warning("⚠️ Невалидный refresh токен (отсутствует user_id)")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    # Проверяем существование пользователя
    user_repo = UserRepository(session)
    user = await user_repo.get_by(id=user_id)

    if not user:
        log.warning(f"⚠️ Пользователь не найден при обновлении токена: {user_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )

    if not user.is_active:
        log.warning(f"⚠️ Попытка обновления токена неактивным пользователем: {user.email}")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User is inactive",
        )

    if payload.get("tv", 0) != user.token_version:
        await record_event(
            SecurityEventType.REVOKED_TOKEN_USED,
            RequestMeta.from_request(request),
            user_id=user.id,
            email=user.email,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    # Создаем новый access token
    access_token = security.create_access_token(
        data={"sub": str(user.id), "tv": user.token_version}
    )

    # Обновляем куку с access token
    await set_cookies(response=response, access_token=access_token, refresh_token=None)

    log.info(f"✅ Токен обновлен для пользователя: {user.email}")

    return access_token


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    response_model=dict,
    summary="Выход из системы",
    description="Очищает все токены аутентификации",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.UPDATE,
            resource_type=ResourceType.USER,
        )
    ],
)
async def logout(
    request: Request,
    current_user: CurrentActiveUser,
    response: Response,
):
    """
    Выход из системы - очистка всех токенов.
    """
    # Очищаем все куки аутентификации
    cookies_to_clear = [
        "access_token",
        "refresh_token",
    ]

    for cookie_name in cookies_to_clear:
        response.delete_cookie(
            key=cookie_name,
            path="/",
            domain=None,  # Allow deletion across all domains
        )

    log.info(f"✅ Пользователь вышел из системы: {current_user.email}")
    await record_event(
        SecurityEventType.LOGOUT,
        RequestMeta.from_request(request),
        user_id=current_user.id,
        email=current_user.email,
    )

    return {
        "message": "Successfully logged out",
        "redirect_to": "/login",
    }


@router.get(
    "/me",
    status_code=status.HTTP_200_OK,
    response_model=UserMe,
    summary="Получить текущего пользователя",
    description="Возвращает информацию о текущем аутентифицированном пользователе",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.READ,
            resource_type=ResourceType.USER,
        )
    ],
)
async def get_current_user(
    current_user: CurrentActiveUser,
):
    """
    Получить информацию о текущем пользователе.
    """
    return current_user


@router.put(
    "/me",
    status_code=status.HTTP_200_OK,
    response_model=UserMe,
    summary="Обновить профиль пользователя",
    description="Обновление доступных полей профиля текущего пользователя",
    dependencies=[
        require_access(
            required_role=UserRole.USER,
            required_permission=Permission.UPDATE,
            resource_type=ResourceType.USER,
        )
    ],
)
async def update_profile(
    update_data: UserUpdate,
    current_user: CurrentActiveUser,
    session: SessionDep,
):
    """
    Обновление профиля пользователя.
    """
    try:
        update_dict = update_data.model_dump(
            exclude_unset=True,
        )

        if not update_dict:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No fields provided for update",
            )

        user_repo = UserRepository(session)
        updated_user = await user_repo.update(
            current_user,
            update_dict,
        )
        log.info(f"✅ Профиль пользователя обновлен: {current_user.email}")

        return updated_user
    except ValueError as e:
        log.warning(f"⚠️ Ошибка валидации при обновлении профиля: {str(e)[:100]}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )


_update_me = require_access(
    required_role=UserRole.USER,
    required_permission=Permission.UPDATE,
    resource_type=ResourceType.USER,
)


@router.put(
    "/me/avatar",
    response_model=UserMe,
    summary="Загрузить фото профиля",
    description=(
        "JPEG, PNG или WebP до 256 КБ (тип определяется по содержимому). "
        "Клиент заранее ужимает фото до 320×320. avatar_url начинает указывать на загруженный файл"
    ),
    dependencies=[_update_me],
)
@limiter.limit("10/minute")
async def upload_avatar(
    request: Request,
    current_user: CurrentActiveUser,
    session: SessionDep,
    file: UploadFile = File(...),
):
    data = await file.read(AVATAR_MAX_BYTES + 1)
    return await save_avatar(session, current_user, data)


@router.delete(
    "/me/avatar",
    response_model=UserMe,
    summary="Удалить фото профиля",
    description="Удаляет загруженное фото и очищает avatar_url — показываются инициалы",
    dependencies=[_update_me],
)
async def delete_avatar(current_user: CurrentActiveUser, session: SessionDep):
    return await remove_avatar(session, current_user)


FORGOT_PASSWORD_MIN_SECONDS = 0.4

FORGOT_PASSWORD_MESSAGE = (
    "Если аккаунт с таким email существует, мы отправили на него ссылку для сброса пароля"
)


@router.post(
    "/forgot-password",
    status_code=status.HTTP_200_OK,
    response_model=ForgotPasswordResponse,
    summary="Запрос на сброс пароля",
    description="Всегда отвечает одинаково; если аккаунт есть, отправляет ссылку для сброса",
)
@limiter.limit("3/minute")  # 3 попытки в минуту
async def forgot_password(
    forgot_data: ForgotPasswordRequest,
    session: SessionDep,
    request: Request,
    background_tasks: BackgroundTasks,
    service: AuthServiceDep,
):
    started = time.monotonic()
    await service.request_password_reset(forgot_data.email, background_tasks)
    await record_event(
        SecurityEventType.PASSWORD_RESET_REQUESTED,
        RequestMeta.from_request(request),
        email=forgot_data.email.lower().strip(),
    )
    # Выравниваем время ответа для известного и неизвестного email (нет перебора по таймингу)
    remaining = FORGOT_PASSWORD_MIN_SECONDS - (time.monotonic() - started)
    if remaining > 0:
        await asyncio.sleep(remaining)
    return ForgotPasswordResponse(message=FORGOT_PASSWORD_MESSAGE)


@router.post(
    "/reset-password",
    status_code=status.HTTP_200_OK,
    response_model=ForgotPasswordResponse,
    summary="Сброс пароля по токену из письма",
)
@limiter.limit("10/minute")
async def reset_password(
    reset_data: ResetPasswordRequest, session: SessionDep, request: Request, service: AuthServiceDep
):
    try:
        user_id = await service.reset_password(reset_data.token, reset_data.new_password)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    await record_event(
        SecurityEventType.PASSWORD_RESET_COMPLETED,
        RequestMeta.from_request(request),
        user_id=user_id,
    )
    return ForgotPasswordResponse(message="Пароль изменён. Войдите с новым паролем")
