"""TOTP (RFC 6238): шестизначные коды из приложения-аутентификатора, шаг 30 секунд.

Реализация на стандартной библиотеке. Секрет хранится в БД зашифрованным Fernet с ключом,
выведенным из SECRET_KEY (как ключ ИИ). Смена SECRET_KEY делает секреты нечитаемыми —
тогда 2FA сбрасывается скриптом ``python -m app.scripts.reset_mfa <email>``.
"""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from cryptography.fernet import Fernet, InvalidToken

from app.core.configs import settings

STEP_SECONDS = 30
DIGITS = 6
#: Допуск рассинхрона часов: ±1 шаг (±30 с)
WINDOW = 1
ISSUER = "InterviewBox"
_FERNET_CONTEXT = b"interviewbox:totp-secret:v1"


def generate_secret() -> str:
    """Случайный секрет 160 бит в base32 (без '=')."""
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret_b32: str) -> bytes:
    padded = secret_b32.upper() + "=" * (-len(secret_b32) % 8)
    return base64.b32decode(padded)


def code_at(secret_b32: str, step: int) -> str:
    digest = hmac.new(_key(secret_b32), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def current_step(now: float | None = None) -> int:
    return int((time.time() if now is None else now) // STEP_SECONDS)


def verify(secret_b32: str, code: str, last_step: int | None = None) -> int | None:
    """Шаг, на котором код совпал, или None. Коды шагов <= last_step не принимаются (повтор)."""
    code = "".join(code.split())
    if len(code) != DIGITS or not code.isdigit():
        return None
    now_step = current_step()
    for step in range(now_step - WINDOW, now_step + WINDOW + 1):
        if last_step is not None and step <= last_step:
            continue
        if hmac.compare_digest(code_at(secret_b32, step), code):
            return step
    return None


def provisioning_uri(secret_b32: str, account: str) -> str:
    label = quote(f"{ISSUER}:{account}")
    return (
        f"otpauth://totp/{label}?secret={secret_b32}&issuer={quote(ISSUER)}"
        f"&algorithm=SHA1&digits={DIGITS}&period={STEP_SECONDS}"
    )


def _fernet() -> Fernet:
    secret = settings.auth.secret_key.get_secret_value().encode()
    derived = hmac.new(secret, _FERNET_CONTEXT, hashlib.sha256).digest()
    return Fernet(base64.urlsafe_b64encode(derived))


def encrypt_secret(secret_b32: str) -> str:
    return _fernet().encrypt(secret_b32.encode()).decode()


def decrypt_secret(token: str | None) -> str | None:
    if not token:
        return None
    try:
        return _fernet().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        return None
