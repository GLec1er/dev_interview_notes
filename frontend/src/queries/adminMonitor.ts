import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { keys } from './keys';

// ---------------------------------------------------------------- типы (app/schemas/security.py)
export interface DayPoint {
  day: string;
  registrations: number;
  active_users: number;
  attempts: number;
  logins: number;
  failed_logins: number;
}

export interface OverviewStats {
  users_total: number;
  users_active: number;
  users_blocked: number;
  admins: number;
  admins_without_mfa: number;
  new_users_7d: number;
  new_users_30d: number;
  online_now: number;
  active_24h: number;
  active_7d: number;
  attempts_24h: number;
  ai_reviews_24h: number;
  mock_interviews_7d: number;
  feedback_unread: number;
  failed_logins_24h: number;
  locked_accounts: number;
  critical_events_24h: number;
  /** Критические события после последней отметки «просмотрено» этим админом */
  critical_unreviewed: number;
  security_reviewed_at: string | null;
  admin_actions_24h: number;
  active_subscriptions: number;
  questions_total: number;
  questions_published: number;
  series: DayPoint[];
}

export type Severity = 'info' | 'warning' | 'critical';

export interface SecurityEvent {
  id: string;
  created_at: string;
  event_type: string;
  severity: Severity;
  user_id: string | null;
  email: string | null;
  ip: string | null;
  user_agent: string | null;
  request_id: string | null;
  details: Record<string, unknown> | null;
}

export interface AuditEntry {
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

export interface ActivityEntry {
  at: string;
  kind: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  title: string | null;
  detail: string | null;
}

export interface UserDetails {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: 'user' | 'admin';
  is_active: boolean;
  email_verified: boolean | null;
  created_at: string;
  last_login: string | null;
  last_seen_at: string | null;
  last_seen_ip: string | null;
  failed_login_attempts: number;
  locked_until: string | null;
  mfa_enabled: boolean;
  subscription: string | null;
  stats: {
    attempts_total: number;
    attempts_7d: number;
    questions_completed: number;
    favorites: number;
    notes: number;
    ai_reviews: number;
    mock_interviews: number;
    feedback: number;
  };
  recent_security: SecurityEvent[];
  recent_activity: ActivityEntry[];
  recent_admin_actions: AuditEntry[];
}

export interface MfaStatus {
  enabled: boolean;
  enabled_at: string | null;
  pending: boolean;
}

export interface MfaSetup {
  secret: string;
  otpauth_uri: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
}

// ---------------------------------------------------------------- запросы
const MINUTE = 60_000;

/** Сводка админки; обновляется раз в минуту, пока вкладка открыта. */
export const useAdminOverview = () =>
  useQuery({
    queryKey: keys.admin('overview'),
    queryFn: async ({ signal }) => (await api.get<OverviewStats>('/admin/overview', { signal })).data,
    refetchInterval: MINUTE,
  });

export interface SecurityEventFilters {
  page: number;
  limit: number;
  eventType?: string;
  severity?: Severity | '';
  q?: string;
  userId?: string;
  since?: string;
}

export const useSecurityEvents = (f: SecurityEventFilters) =>
  useQuery({
    queryKey: keys.admin('security-events', f),
    queryFn: async ({ signal }) =>
      (
        await api.get<Paged<SecurityEvent>>('/admin/security-events', {
          signal,
          params: {
            limit: f.limit,
            offset: (f.page - 1) * f.limit,
            event_type: f.eventType || undefined,
            severity: f.severity || undefined,
            q: f.q?.trim() || undefined,
            user_id: f.userId || undefined,
            since: f.since || undefined,
          },
        })
      ).data,
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

/** «Отметить просмотренными»: журнал не меняется, у админа запоминается момент просмотра. */
export const useReviewSecurity = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.post<{ reviewed_at: string }>('/admin/security-events/review')).data,
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'security-events'] }),
        qc.invalidateQueries({ queryKey: ['admin', 'audit'] }),
      ]),
  });
};

/** Событие появилось после последней отметки «просмотрено» (без отметки — все новые). */
export const isUnreviewed = (createdAt: string, reviewedAt: string | null | undefined) =>
  !reviewedAt || new Date(createdAt).getTime() > new Date(reviewedAt).getTime();

export const useUserDetails = (userId: string | null) =>
  useQuery({
    queryKey: keys.admin('user-details', { userId }),
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => (await api.get<UserDetails>(`/admin/users/${userId}`, { signal })).data,
  });

const invalidateUsers = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
    qc.invalidateQueries({ queryKey: ['admin', 'user-details'] }),
    qc.invalidateQueries({ queryKey: ['admin', 'security-events'] }),
    qc.invalidateQueries({ queryKey: ['admin', 'overview'] }),
  ]);

export const useRevokeSessions = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => (await api.post(`/admin/users/${userId}/revoke-sessions`)).data,
    onSettled: () => invalidateUsers(qc),
  });
};

export const useUnlockUser = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await api.post(`/admin/users/${userId}/unlock`);
    },
    onSettled: () => invalidateUsers(qc),
  });
};

export const useResetUserMfa = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await api.delete(`/admin/users/${userId}/mfa`);
    },
    onSettled: () => invalidateUsers(qc),
  });
};

// ---------------------------------------------------------------- 2FA текущего админа
export const useMfaStatus = () =>
  useQuery({
    queryKey: keys.admin('mfa'),
    queryFn: async ({ signal }) => (await api.get<MfaStatus>('/auth/mfa', { signal })).data,
  });

export const useMfaSetup = () =>
  useMutation({
    mutationFn: async () => (await api.post<MfaSetup>('/auth/mfa/setup')).data,
  });

const useMfaChange = (path: 'enable' | 'disable') => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (code: string) => (await api.post<MfaStatus>(`/auth/mfa/${path}`, { code })).data,
    onSuccess: (status) => qc.setQueryData(keys.admin('mfa'), status),
    onSettled: () => invalidateUsers(qc),
  });
};

export const useMfaEnable = () => useMfaChange('enable');
export const useMfaDisable = () => useMfaChange('disable');
