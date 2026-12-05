import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { keys } from './keys';

/** Типы ответов админки (app/schemas/security.py). */
export type ActivityKind =
  | 'register'
  | 'login_success'
  | 'logout'
  | 'password_reset_completed'
  | 'attempt'
  | 'favorite'
  | 'note'
  | 'ai_review'
  | 'mock_interview'
  | 'payment'
  | 'feedback'
  | 'admin_action';

export const ACTIVITY_KINDS: ActivityKind[] = [
  'register',
  'login_success',
  'logout',
  'password_reset_completed',
  'attempt',
  'favorite',
  'note',
  'ai_review',
  'mock_interview',
  'payment',
  'feedback',
  'admin_action',
];

export interface ActivityItem {
  at: string;
  kind: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  title: string | null;
  detail: string | null;
}

export interface ActivityPage {
  items: ActivityItem[];
  has_more: boolean;
}

export interface AuditLogEntry {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  diff: Record<string, unknown> | null;
  ip: string | null;
  user_agent: string | null;
  request_id: string | null;
}

export interface FeedbackEntry {
  id: string;
  created_at: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  feedback_type: string;
  subject: string;
  message: string;
  sent_at: string | null;
  read_at: string | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
}

export type Period = '24h' | '7d' | '30d' | 'all';

const PERIOD_HOURS: Record<Period, number | null> = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30, all: null };

/** Начало периода в ISO; округляем до минуты, чтобы ключ запроса не менялся на каждом рендере. */
export const periodSince = (period: Period, now = Date.now()): string | undefined => {
  const hours = PERIOD_HOURS[period];
  if (hours == null) return undefined;
  const minute = Math.floor(now / 60_000) * 60_000;
  return new Date(minute - hours * 3_600_000).toISOString();
};

export const ACTIVITY_PAGE_SIZE = 50;

export interface ActivityFilters {
  userId?: string;
  kinds?: string[];
  since?: string;
}

/** Лента активности: страницы по 50, «Показать ещё», автообновление раз в 30 с. */
export const useAdminActivity = ({ userId, kinds = [], since }: ActivityFilters) =>
  useInfiniteQuery({
    queryKey: keys.admin('activity', { userId: userId ?? '', kinds: [...kinds].sort(), since: since ?? '' }),
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }): Promise<ActivityPage> => {
      const params = new URLSearchParams();
      if (userId) params.append('user_id', userId);
      kinds.forEach((k) => params.append('kind', k));
      if (since) params.append('since', since);
      params.append('limit', String(ACTIVITY_PAGE_SIZE));
      params.append('offset', String(pageParam));
      const { data } = await api.get<ActivityPage>(`/admin/activity?${params.toString()}`, { signal });
      return data;
    },
    getNextPageParam: (last, pages) => (last.has_more ? pages.length * ACTIVITY_PAGE_SIZE : undefined),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  });

export interface AuditFilters {
  page: number;
  limit: number;
  q?: string;
  entity?: string;
  method?: string;
  since?: string;
  actorId?: string;
  entityId?: string;
}

export const useAuditLog = ({ page, limit, q, entity, method, since, actorId, entityId }: AuditFilters) =>
  useQuery({
    queryKey: keys.admin('audit-log', { page, limit, q: q?.trim() || '', entity: entity ?? '', method: method ?? '', since: since ?? '', actorId: actorId ?? '', entityId: entityId ?? '' }),
    queryFn: async ({ signal }): Promise<Paged<AuditLogEntry>> => {
      const { data } = await api.get<Paged<AuditLogEntry>>('/admin/audit-log', {
        signal,
        params: {
          limit,
          offset: (page - 1) * limit,
          q: q?.trim() || undefined,
          entity: entity || undefined,
          method: method || undefined,
          since: since || undefined,
          actor_id: actorId || undefined,
          entity_id: entityId || undefined,
        },
      });
      return data;
    },
    placeholderData: keepPreviousData,
  });

export const useAuditEntities = () =>
  useQuery({
    queryKey: keys.admin('audit-entities'),
    queryFn: async ({ signal }): Promise<string[]> => (await api.get<string[]>('/admin/audit-log/entities', { signal })).data,
    staleTime: 5 * 60_000,
  });

export const useAdminFeedback = ({ unread, page, limit }: { unread: boolean; page: number; limit: number }) =>
  useQuery({
    queryKey: keys.admin('feedback', { unread, page, limit }),
    queryFn: async ({ signal }): Promise<Paged<FeedbackEntry>> => {
      const { data } = await api.get<Paged<FeedbackEntry>>('/admin/feedback', {
        signal,
        params: { unread: unread || undefined, limit, offset: (page - 1) * limit },
      });
      return data;
    },
    placeholderData: keepPreviousData,
  });

export const useMarkFeedbackRead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post(`/admin/feedback/${id}/read`),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'feedback'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
      ]),
  });
};
