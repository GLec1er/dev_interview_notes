import { isAxiosError } from 'axios';
import type { PaymentStatus, Subscription } from '../../types';

export const money = (minor: number, currency = 'RUB') =>
  (minor / 100).toLocaleString('ru-RU', { style: 'currency', currency, maximumFractionDigits: minor % 100 ? 2 : 0 });

export const date = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export const FEATURE_LABELS: Record<string, string> = {
  'jobs.feed': 'Подбор вакансий под ваш профиль',
  'jobs.queue': 'Очередь откликов с готовыми черновиками',
};

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; color: 'default' | 'success' | 'warning' | 'error' }> = {
  pending: { label: 'Ожидает оплаты', color: 'warning' },
  succeeded: { label: 'Оплачен', color: 'success' },
  canceled: { label: 'Отменён', color: 'default' },
  refunded: { label: 'Возвращён', color: 'default' },
};

export const subscriptionState = (s: Subscription): string => {
  if (!s.is_effective) return s.status === 'canceled' ? 'Отозвана' : 'Закончилась';
  return s.cancel_at_period_end ? 'Продление отменено' : 'Действует';
};

export const errorText = (err: unknown, fallback: string) => {
  if (isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === 'string') return detail;
  }
  return fallback;
};
