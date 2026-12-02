from datetime import datetime, timedelta
from typing import Optional, Dict, Any
from uuid import UUID
from jose import JWTError, jwt
from passlib.context import CryptContext
from fastapi.security import OAuth2PasswordBearer, HTTPBearer
from fastapi import HTTPException, status
from starlette.concurrency import run_in_threadpool

from app.core.configs import settings
from app.schemas.user import Token

# Конфигурация
pwd_context = CryptContext(
    schemes=["bcrypt"], 
    deprecated="auto",
)


def check_password_backend() -> None:
    """Fail fast if the bcrypt backend is missing or broken (passlib loads it lazily)."""
    pwd_context.hash("probe")


# OAuth2 для паролей
oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.app.api_prefix}/auth/login",
    auto_error=False,  # Не выбрасывать ошибку 401 автоматически
)

# Для API ключей (если нужно)
http_bearer = HTTPBearer(auto_error=False)


class SecurityUtils:
    """Утилиты для работы с безопасностью."""
    
    @staticmethod
    def verify_password(
        plain_password: str, 
        hashed_password: str
    ) -> bool:
        """Проверить пароль."""
        return pwd_context.verify(plain_password, hashed_password)
    
    @staticmethod
    def get_password_hash(password: str) -> str:
        """Хешировать пароль."""
        return pwd_context.hash(password)
    
    @staticmethod
    async def averify_password(plain_password: str, hashed_password: str) -> bool:
        """Проверить пароль, не блокируя event loop (bcrypt ~100–300 мс)."""
        return await run_in_threadpool(pwd_context.verify, plain_password, hashed_password)

    @staticmethod
    async def aget_password_hash(password: str) -> str:
        """Хешировать пароль, не блокируя event loop."""
        return await run_in_threadpool(pwd_context.hash, password)

    @staticmethod
    def create_access_token(
        data: Dict[str, Any], 
        expires_delta: Optional[timedelta] = None
    ) -> str:
        """Создать access токен."""
        to_encode = data.copy()
        
        if expires_delta:
            expire = datetime.now() + expires_delta
        else:
            expire = datetime.now() + timedelta(
                minutes=settings.auth.access_token_expire_minutes,
            )
        
        to_encode.update({
            "exp": expire,
            "type": "access",
            "iat": datetime.now(),
        })
        
        encoded_jwt = jwt.encode(
            to_encode, 
            settings.auth.secret_key.get_secret_value(),
            algorithm=settings.auth.algorithm,
        )
        return encoded_jwt
    
    @staticmethod
    def create_refresh_token(
        user_id: str, 
        expires_delta: Optional[timedelta] = None,
        token_version: int = 0,
    ) -> str:
        """Создать refresh токен."""
        if expires_delta:
            expire = datetime.now() + expires_delta
        else:
            expire = datetime.now() + timedelta(
                days=settings.auth.refresh_token_expire_days,
            )
        
        to_encode = {
            "sub": str(user_id),
            "tv": token_version,
            "exp": expire,
            "type": "refresh",
            "iat": datetime.now(),
        }
        
        encoded_jwt = jwt.encode(
            to_encode, 
            settings.auth.refresh_secret_key.get_secret_value(), 
            algorithm=settings.auth.algorithm,
        )
        return encoded_jwt
    
    @staticmethod
    def verify_token(
        token: str, 
        is_refresh: bool = False,
    ) -> Dict[str, Any]:
        """Верифицировать токен."""
        try:
            secret_key = (
                settings.auth.refresh_secret_key 
                if is_refresh 
                else settings.auth.secret_key
            )
            
            payload = jwt.decode(
                token, 
                secret_key.get_secret_value(), 
                algorithms=[settings.auth.algorithm,]
            )
            
            # Проверяем тип токена
            token_type = payload.get("type")
            if is_refresh and token_type != "refresh":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid token type",
                )
            elif not is_refresh and token_type != "access":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid token type",
                )
            
            return payload
            
        except JWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Could not validate credentials",
                headers={"WWW-Authenticate": "Bearer"},
            )
        
    def create_tokens(
        self,
        user_id: UUID,
        token_version: int = 0,
    ) -> Token:
        """Создать пару токенов."""
        access_token = self.create_access_token(
            data={"sub": str(user_id), "tv": token_version},
        )
        refresh_token = self.create_refresh_token(
            str(user_id),
            token_version=token_version,
        )
        
        return Token(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_in= settings.auth.access_token_expire_minutes * 60,
        )


security = SecurityUtils()
