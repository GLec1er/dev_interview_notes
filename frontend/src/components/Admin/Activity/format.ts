import type { ActivityItem, Period } from '../../../queries/adminLogs';

// ---------------------------------------------------------------- время
const MINUTE = 60_000;

/** «только что», «5 мин назад», «3 ч назад», «вчера», дальше — дата. */
export const formatRelative = (iso: string, now = Date.now()): string => {
  const diff = now - new Date(iso).getTime();
  if (diff < MINUTE) return 'только что';
  if (diff < 60 * MINUTE) return `${Math.floor(diff / MINUTE)} мин назад`;
  if (diff < 24 * 60 * MINUTE) return `${Math.floor(diff / (60 * MINUTE))} ч назад`;
  if (diff < 48 * 60 * MINUTE) return 'вчера';
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const formatFull = (iso: string): string =>
  new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

export const PERIODS: { value: Period; label: string }[] = [
  { value: '24h', label: '24 часа' },
  { value: '7d', label: '7 дней' },
  { value: '30d', label: '30 дней' },
  { value: 'all', label: 'Всё время' },
];

const LEVELS: Record<string, string> = { passed: 'Знаю', partial: 'Частично', failed: 'Не знаю' };
const AI_STATUS: Record<string, string> = { pending: 'в процессе', completed: 'готово', failed: 'ошибка', skipped: '«не знаю»' };
const PAYMENT_STATUS: Record<string, string> = {
  pending: 'ожидает',
  succeeded: 'оплачен',
  canceled: 'отменён',
  refunded: 'возврат',
};

const hintsLabel = (n: number) => (n === 1 ? '+1 подсказка' : `+${n} подсказки`);

const money = (minor: number, currency: string) => {
  try {
    return new Intl.NumberFormat('ru-RU', { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${minor / 100} ${currency}`;
  }
};

const shortUa = (ua: string) => {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null;
  return [browser, os].filter(Boolean).join(', ') || ua.slice(0, 60);
};

/** Заголовок и человекочитаемая деталь события (кодировки — app/services/admin_monitor.py). */
export const describeActivity = (item: Pick<ActivityItem, 'kind' | 'title' | 'detail'>): { title: string | null; detail: string | null } => {
  const { kind, title, detail } = item;
  const parts = (detail ?? '').split(':');
  switch (kind) {
    case 'attempt': {
      const level = LEVELS[parts[0]] ?? parts[0];
      const hints = Number(parts[1] ?? 0);
      return { title, detail: hints > 0 ? `${level} · ${hintsLabel(hints)}` : level };
    }
    case 'ai_review': {
      const [aiKind, status, score] = parts;
      const prefix = aiKind === 'follow_up' ? 'ИИ, уточнение' : 'ИИ';
      if (status === 'completed' && score) return { title, detail: `${prefix}: ${score}/10` };
      return { title, detail: `${prefix}: ${AI_STATUS[status] ?? status}` };
    }
    case 'mock_interview': {
      const grade = parts[0];
      const finished = parts.slice(1).join(':');
      return { title, detail: `Собеседование ${grade} · ${finished ? 'завершено' : 'не завершено'}` };
    }
    case 'payment': {
      const [status, amount, currency] = parts;
      const sum = amount && currency ? money(Number(amount), currency) : '';
      return { title: title ? `Тариф ${title}` : null, detail: `Платёж ${sum} · ${PAYMENT_STATUS[status] ?? status}`.replace('  ', ' ') };
    }
    case 'login_success':
    case 'logout':
    case 'password_reset_completed':
      return { title: title ? `IP ${title}` : null, detail: detail ? shortUa(detail) : null };
    case 'feedback':
      return { title, detail: detail ? `Тип: ${detail}` : null };
    case 'admin_action':
      return { title, detail: detail ? `ID ${detail}` : null };
    default:
      return { title, detail };
  }
};

