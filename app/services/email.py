"""Сервис для отправки email."""

from datetime import datetime
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape

import aiosmtplib

from app.core.configs import settings
from app.core.loggers import log
from app.services.smtp import smtp_client_kwargs


class EmailService:
    """Сервис отправки email."""

    def __init__(self):
        self.email_settings = settings.email

    def build_password_reset_message(
        self, to_email: str, first_name: str, reset_url: str
    ) -> MIMEMultipart:
        """Письмо сброса пароля; имя и ссылка экранируются, заголовок — без CR/LF."""
        # Создаем сообщение
        message = MIMEMultipart("alternative")
        message["Subject"] = "Восстановление пароля - InterviewBox"
        message["From"] = f"{self.email_settings.sender_name} <{self.email_settings.sender_email}>"
        message["To"] = " ".join(to_email.split())

        # HTML версия письма
        html_content = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
        </head>
        <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background-color: #F7FAFC; color: #2D3748; line-height: 1.6;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #FFFFFF; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);">

                <!-- Шапка -->
                <div style="background: linear-gradient(135deg, #3182CE 0%, #2C5282 100%); padding: 32px; text-align: center;">
                    <h1 style="color: white; margin: 0; font-weight: 700; font-size: 28px;">Восстановление пароля</h1>
                    <p style="color: rgba(255, 255, 255, 0.9); margin: 8px 0 0 0; font-size: 16px;">InterviewBox</p>
                </div>

                <!-- Контент -->
                <div style="padding: 40px;">
                    <!-- Приветствие -->
                    <div style="margin-bottom: 32px;">
                        <h2 style="color: #2D3748; margin: 0 0 16px 0; font-weight: 600; font-size: 20px;">
                            👋 Привет, {escape(first_name)}!
                        </h2>
                        <p style="color: #4A5568; margin: 0; font-size: 16px;">
                            Был выполнен запрос на восстановление пароля для вашего аккаунта.
                            Нажмите кнопку ниже, чтобы задать новый пароль.
                        </p>
                    </div>

                    <!-- Важное уведомление -->
                    <div style="background-color: #FFF5F5; border-left: 4px solid #E53E3E; padding: 20px; border-radius: 6px; margin-bottom: 32px;">
                        <div style="display: flex; align-items: flex-start;">
                            <div style="color: #E53E3E; margin-right: 12px; flex-shrink: 0;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="12" y1="8" x2="12" y2="12"></line>
                                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                                </svg>
                            </div>
                            <div>
                                <h4 style="color: #2D3748; margin: 0 0 8px 0; font-weight: 600; font-size: 16px;">
                                    Важная информация
                                </h4>
                                <p style="color: #4A5568; margin: 0; font-size: 14px;">
                                    Ссылка одноразовая и действует {self.email_settings.password_reset_expire_minutes} минут.
                                </p>
                            </div>
                        </div>
                    </div>

                    <!-- Кнопка входа -->
                    <div style="text-align: center; margin-bottom: 32px;">
                        <a href="{escape(reset_url, quote=True)}" style="display: inline-block; background: linear-gradient(135deg, #3182CE 0%, #2B6CB0 100%); color: white; text-decoration: none; padding: 16px 40px; border-radius: 8px; font-weight: 600; font-size: 16px; letter-spacing: 0.3px; box-shadow: 0 4px 12px rgba(49, 130, 206, 0.3); transition: all 0.2s;">
                            Задать новый пароль →
                        </a>
                    </div>

                    <!-- Дополнительная информация -->
                    <div style="padding-top: 24px; border-top: 1px solid #E2E8F0;">
                        <p style="color: #718096; margin: 0 0 8px 0; font-size: 14px; text-align: center;">
                            <strong>Не вы запрашивали восстановление?</strong>
                        </p>
                        <p style="color: #718096; margin: 0; font-size: 14px; text-align: center;">
                            Пожалуйста, проигнорируйте это письмо или свяжитесь с нашей службой поддержки.
                        </p>
                    </div>
                </div>

                <!-- Футер -->
                <div style="background-color: #F7FAFC; padding: 24px; text-align: center; border-top: 1px solid #E2E8F0;">
                    <p style="color: #718096; margin: 0 0 8px 0; font-size: 14px;">
                        <strong>InterviewBox</strong> — платформа для подготовки к собеседованиям
                    </p>
                    <p style="color: #A0AEC0; margin: 0; font-size: 13px;">
                        © {datetime.now().year} InterviewBox. Все права защищены.
                    </p>
                </div>

            </div>
        </body>
        </html>
        """

        # Добавляем обе версии
        part = MIMEText(html_content, "html")
        message.attach(part)
        return message

    async def send_password_reset_email(
        self,
        to_email: str,
        first_name: str,
        reset_url: str,
    ) -> bool:
        """
        Отправляет письмо со ссылкой для сброса пароля.

        Args:
            to_email: Email адрес получателя
            first_name: Имя пользователя
            reset_url: Ссылка с одноразовым токеном

        Returns:
            True если успешно отправлено, False в случае ошибки
        """
        try:
            message = self.build_password_reset_message(to_email, first_name, reset_url)

            # Отправляем письмо
            async with aiosmtplib.SMTP(**smtp_client_kwargs(self.email_settings)) as smtp:
                await smtp.login(
                    self.email_settings.smtp_user,
                    self.email_settings.smtp_password,
                )
                await smtp.send_message(message)

            log.info("✅ Письмо для сброса пароля отправлено")
            return True

        except Exception as e:
            log.error(f"❌ Ошибка при отправке письма сброса пароля: {e}")
            return False

    def build_security_alert_message(
        self, to_email: str, first_name: str, subject: str, lines: list[str]
    ) -> MIMEMultipart:
        """Короткое письмо-оповещение безопасности; все подставляемые строки экранируются."""
        message = MIMEMultipart("alternative")
        message["Subject"] = " ".join(f"{subject} - InterviewBox".split())
        message["From"] = f"{self.email_settings.sender_name} <{self.email_settings.sender_email}>"
        message["To"] = " ".join(to_email.split())
        items = "".join(f"<li>{escape(line)}</li>" for line in lines)
        when = datetime.now().strftime("%d.%m.%Y %H:%M")
        html = (
            '<!DOCTYPE html><html><head><meta charset="UTF-8"></head>'
            '<body style="font-family: -apple-system, Segoe UI, Roboto, sans-serif; color: #2D3748;">'
            f"<h2>{escape(subject)}</h2>"
            f"<p>Привет, {escape(first_name)}! {escape(when)} произошло событие безопасности:</p>"
            f"<ul>{items}</ul>"
            "<p style='color:#718096;font-size:13px'>Письмо отправлено автоматически.</p>"
            "</body></html>"
        )
        text = f"{subject}\n\n" + "\n".join(lines)
        message.attach(MIMEText(text, "plain", "utf-8"))
        message.attach(MIMEText(html, "html", "utf-8"))
        return message

    async def send_security_alert(
        self, to_email: str, first_name: str, subject: str, lines: list[str]
    ) -> bool:
        """Отправить оповещение безопасности. Ошибка SMTP только логируется."""
        try:
            message = self.build_security_alert_message(to_email, first_name, subject, lines)
            async with aiosmtplib.SMTP(**smtp_client_kwargs(self.email_settings)) as smtp:
                await smtp.login(self.email_settings.smtp_user, self.email_settings.smtp_password)
                await smtp.send_message(message)
            log.info("✅ Оповещение безопасности отправлено")
            return True
        except Exception as e:
            log.error(f"❌ Ошибка при отправке оповещения безопасности: {e}")
            return False
