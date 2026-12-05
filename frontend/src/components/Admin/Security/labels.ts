/** Подписи событий безопасности и форматирование дат для разделов админки. */

export { relativeTime } from '../relativeTime';

export const EVENT_LABELS: Record<string, string> = {
  login_success: 'Вход',
  login_failed: 'Неудачный вход',
  account_locked: 'Аккаунт заблокирован',
  logout: 'Выход',
  register: 'Регистрация',
  password_reset_requested: 'Запрос сброса пароля',
  password_reset_completed: 'Пароль сброшен',
  revoked_token_used: 'Отозванный токен',
  admin_access_denied: 'Попытка входа в админку',
  admin_login_new_ip: 'Вход админа с нового IP',
  mfa_enabled: '2FA включена',
  mfa_disabled: '2FA выключена',
  mfa_failed: 'Неверный код 2FA',
  sessions_revoked: 'Сессии отозваны',
  account_unlocked: 'Блокировка снята',
  origin_rejected: 'Чужой Origin (CSRF)',
};

export const eventLabel = (type: string) => EVENT_LABELS[type] ?? type;

const REASONS: Record<string, string> = {
  bad_password: 'неверный пароль',
  unknown_email: 'нет такого email',
  locked: 'аккаунт заблокирован',
  bad_otp: 'неверный код 2FA',
};

/** Короткое человекочитаемое описание details события. */
export const eventDetails = (details: Record<string, unknown> | null): string => {
  if (!details) return '';
  const parts: string[] = [];
  const reason = details.reason;
  if (typeof reason === 'string') parts.push(REASONS[reason] ?? reason);
  if (typeof details.attempts === 'number') parts.push(`попытка №${details.attempts}`);
  if (typeof details.minutes === 'number') parts.push(`на ${details.minutes} мин`);
  if (typeof details.path === 'string') parts.push(`${details.method ?? ''} ${details.path}`.trim());
  if (typeof details.origin === 'string') parts.push(`Origin: ${details.origin}`);
  if (typeof details.by === 'string') parts.push(`админ: ${details.by}`);
  if (details.admin === true) parts.push('администратор');
  if (details.mfa === true) parts.push('с 2FA');
  if (typeof details.stage === 'string') parts.push(details.stage === 'enable' ? 'при включении' : 'при выключении');
  return parts.join(' · ');
};

export const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

/** Грубое описание браузера/ОС по User-Agent для таблиц. */
export const shortUserAgent = (ua: string | null | undefined): string => {
  if (!ua) return '—';
  const os = /Windows/.test(ua) ? 'Windows' : /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /YaBrowser/.test(ua) ? 'Яндекс' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /curl|python|httpx|Go-http/i.test(ua) ? 'скрипт' : '';
  return [browser, os].filter(Boolean).join(', ') || ua.slice(0, 40);
};

type SeverityTokens = { danger: string; dangerSoft: string; warning: string; warningSoft: string };

/**
 * Цвета чипа важности. Тема глобально красит все чипы в нейтральный (border/textMuted),
 * поэтому `color="error"` у Chip не виден — задаём цвета явно через токены.
 */
export const severitySx = (c: SeverityTokens, severity: string, filled = false) => {
  if (severity === 'critical') {
    return filled
      ? { color: '#fff', backgroundColor: c.danger, borderColor: c.danger }
      : { color: c.danger, backgroundColor: c.dangerSoft, borderColor: c.danger, '& .MuiChip-icon': { color: c.danger } };
  }
  if (severity === 'warning') {
    return { color: c.warning, backgroundColor: c.warningSoft, borderColor: c.warning, '& .MuiChip-icon': { color: c.warning } };
  }
  return {};
};
