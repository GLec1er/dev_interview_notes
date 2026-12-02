"""Общие параметры SMTP-клиента: TLS обязателен, кроме явного SMTP_SECURITY=none (только вне production)."""
import ssl
from typing import Any, Dict


def smtp_client_kwargs(email_settings) -> Dict[str, Any]:
    security = email_settings.smtp_security
    kwargs: Dict[str, Any] = {
        "hostname": email_settings.smtp_server,
        "port": email_settings.smtp_port,
        "timeout": 30,
    }
    if security == "tls":
        # Неявный TLS (обычно порт 465)
        kwargs.update(use_tls=True, start_tls=False, tls_context=ssl.create_default_context())
    elif security == "starttls":
        # STARTTLS обязателен: если сервер его не объявил или он вырезан, соединение падает
        kwargs.update(use_tls=False, start_tls=True, tls_context=ssl.create_default_context())
    else:  # "none"
        kwargs.update(use_tls=False, start_tls=False)
    return kwargs
