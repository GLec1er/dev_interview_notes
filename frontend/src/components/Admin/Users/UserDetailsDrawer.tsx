import { lazy, Suspense, useState, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Close as CloseIcon,
  LockOpenOutlined as UnlockIcon,
  LogoutOutlined as RevokeIcon,
  PhonelinkEraseOutlined as ResetMfaIcon,
} from '@mui/icons-material';
import { useAuth } from '../../../context/auth-context';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useResetUserMfa, useRevokeSessions, useUnlockUser, useUserDetails } from '../../../queries/adminMonitor';
import { radius, useTokens } from '../../../theme/tokens';
import { ConfirmDialog } from '../../ui';
import { eventDetails, eventLabel, formatDateTime, relativeTime, shortUserAgent } from '../Security/labels';

const AdminActivity = lazy(() => import('../Activity').then((m) => ({ default: m.AdminActivity })));

type Action = 'revoke' | 'unlock' | 'mfa';

const ACTIONS: Record<Action, { title: string; text: (email: string) => string; confirm: string }> = {
  revoke: {
    title: 'Разлогинить на всех устройствах?',
    text: (e) => `Все сессии ${e} будут завершены, войти можно будет заново паролем.`,
    confirm: 'Разлогинить',
  },
  unlock: {
    title: 'Снять блокировку?',
    text: (e) => `Счётчик неудачных входов ${e} обнулится, вход снова станет доступен.`,
    confirm: 'Разблокировать',
  },
  mfa: {
    title: 'Сбросить 2FA?',
    text: (e) => `Двухфакторная защита ${e} будет выключена, все сессии завершены. Делайте это, только если владелец потерял телефон и вы уверены, что это он.`,
    confirm: 'Сбросить 2FA',
  },
};

const Stat = ({ label, value }: { label: string; value: number | string }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ p: 1.5, border: `1px solid ${c.border}`, borderRadius: `${radius.md}px` }}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography sx={{ fontSize: '1.25rem', fontWeight: 650 }}>{value}</Typography>
    </Box>
  );
};

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <Stack direction="row" spacing={2} justifyContent="space-between" sx={{ py: 0.5 }}>
    <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>
      {label}
    </Typography>
    <Typography variant="body2" component="div" sx={{ textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>
      {children}
    </Typography>
  </Stack>
);

export const UserDetailsDrawer = ({ userId, onClose }: { userId: string | null; onClose: () => void }) => {
  const { c } = useTokens();
  const { user: me } = useAuth();
  const details = useUserDetails(userId);
  const revoke = useRevokeSessions();
  const unlock = useUnlockUser();
  const resetMfa = useResetUserMfa();
  const [tab, setTab] = useState(0);
  const [pending, setPending] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const d = details.data;
  // «сейчас» — момент загрузки карточки: рендер остаётся чистым
  const locked = Boolean(d?.locked_until && new Date(d.locked_until).getTime() > details.dataUpdatedAt);
  const isSelf = d?.id === me?.id;
  const mutation = pending === 'revoke' ? revoke : pending === 'unlock' ? unlock : resetMfa;
  const actionError = revoke.error ?? unlock.error ?? resetMfa.error;

  const run = async () => {
    if (!d || !pending) return;
    try {
      await mutation.mutateAsync(d.id);
      setNotice(pending === 'revoke' ? 'Сессии завершены' : pending === 'unlock' ? 'Блокировка снята' : '2FA сброшена');
    } catch {
      /* текст ошибки — в actionError */
    } finally {
      setPending(null);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={Boolean(userId)}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: 560 }, p: { xs: 2, sm: 3 } } } }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" sx={{ mb: 2 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="h2" noWrap>
            {d ? `${d.first_name} ${d.last_name}` : 'Пользователь'}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {d?.email}
          </Typography>
        </Box>
        <IconButton onClick={onClose} aria-label="Закрыть карточку">
          <CloseIcon />
        </IconButton>
      </Stack>

      {details.isPending && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress size={28} />
        </Box>
      )}
      {details.isError && <Alert severity="error">Не удалось загрузить карточку пользователя.</Alert>}

      {d && (
        <Stack spacing={2}>
          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Chip size="small" label={d.role === 'admin' ? 'Администратор' : 'Пользователь'} color={d.role === 'admin' ? 'primary' : 'default'} />
            <Chip size="small" label={d.is_active ? 'Активен' : 'Заблокирован'} color={d.is_active ? 'success' : 'default'} variant="outlined" />
            <Chip size="small" label={d.mfa_enabled ? '2FA включена' : '2FA выключена'} color={d.mfa_enabled ? 'success' : d.role === 'admin' ? 'warning' : 'default'} variant="outlined" />
            {locked && <Chip size="small" label="Залочен" color="error" variant="outlined" />}
            {d.subscription && <Chip size="small" label={`Тариф ${d.subscription}`} variant="outlined" />}
          </Stack>

          {notice && (
            <Alert severity="success" onClose={() => setNotice(null)}>
              {notice}
            </Alert>
          )}
          {actionError && <Alert severity="error">{getApiErrorMessage(actionError, 'Действие не выполнено')}</Alert>}

          <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            <Button size="small" variant="outlined" startIcon={<RevokeIcon />} onClick={() => setPending('revoke')}>
              Разлогинить везде
            </Button>
            {locked && (
              <Button size="small" variant="outlined" startIcon={<UnlockIcon />} onClick={() => setPending('unlock')}>
                Снять блокировку
              </Button>
            )}
            {d.mfa_enabled && !isSelf && (
              <Button size="small" variant="outlined" color="warning" startIcon={<ResetMfaIcon />} onClick={() => setPending('mfa')}>
                Сбросить 2FA
              </Button>
            )}
          </Stack>

          <Box>
            <Row label="Зарегистрирован">{formatDateTime(d.created_at)}</Row>
            <Row label="Последняя активность">
              <Tooltip title={formatDateTime(d.last_seen_at)}>
                <span>
                  {relativeTime(d.last_seen_at)}
                  {d.last_seen_ip ? ` · IP ${d.last_seen_ip}` : ''}
                </span>
              </Tooltip>
            </Row>
            <Row label="Последний вход">{formatDateTime(d.last_login)}</Row>
            <Row label="Email подтверждён">{d.email_verified ? 'да' : 'нет'}</Row>
            <Row label="Неудачных входов подряд">{d.failed_login_attempts}</Row>
            {locked && <Row label="Заблокирован до">{formatDateTime(d.locked_until)}</Row>}
          </Box>

          <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            <Stat label="Ответов" value={d.stats.attempts_total} />
            <Stat label="За 7 дней" value={d.stats.attempts_7d} />
            <Stat label="Изучено" value={d.stats.questions_completed} />
            <Stat label="Избранное" value={d.stats.favorites} />
            <Stat label="Заметки" value={d.stats.notes} />
            <Stat label="ИИ-проверки" value={d.stats.ai_reviews} />
            <Stat label="Собеседования" value={d.stats.mock_interviews} />
            <Stat label="Отзывы" value={d.stats.feedback} />
          </Box>

          <Divider />
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" aria-label="История пользователя">
            <Tab label="Активность" />
            <Tab label={`Безопасность (${d.recent_security.length})`} />
            <Tab label={`Действия админов (${d.recent_admin_actions.length})`} />
          </Tabs>

          {tab === 0 && (
            <Suspense fallback={<CircularProgress size={20} />}>
              <AdminActivity embedded userId={d.id} userLabel={d.email} />
            </Suspense>
          )}
          {tab === 1 && (
            <Stack spacing={1} divider={<Divider flexItem />}>
              {d.recent_security.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  Событий нет.
                </Typography>
              )}
              {d.recent_security.map((e) => (
                <Box key={e.id}>
                  <Stack direction="row" justifyContent="space-between" spacing={1}>
                    <Typography variant="body2" sx={{ fontWeight: 550, color: e.severity === 'critical' ? c.danger : e.severity === 'warning' ? c.warning : 'text.primary' }}>
                      {eventLabel(e.event_type)}
                    </Typography>
                    <Tooltip title={formatDateTime(e.created_at)}>
                      <Typography variant="caption" color="text.secondary">
                        {relativeTime(e.created_at)}
                      </Typography>
                    </Tooltip>
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="div">
                    {[e.ip, shortUserAgent(e.user_agent), eventDetails(e.details)].filter((x) => x && x !== '—').join(' · ')}
                  </Typography>
                </Box>
              ))}
            </Stack>
          )}
          {tab === 2 && (
            <Stack spacing={1} divider={<Divider flexItem />}>
              {d.recent_admin_actions.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                  Админы ничего не меняли у этого пользователя.
                </Typography>
              )}
              {d.recent_admin_actions.map((a) => (
                <Box key={a.id}>
                  <Stack direction="row" justifyContent="space-between" spacing={1}>
                    <Typography variant="body2" sx={{ fontFamily: 'monospace', fontSize: 13 }}>
                      {a.action}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {relativeTime(a.created_at)}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" color="text.secondary" component="div">
                    {a.actor_email} {a.ip ? `· ${a.ip}` : ''}
                    {a.diff ? ` · ${JSON.stringify(a.diff).slice(0, 160)}` : ''}
                  </Typography>
                </Box>
              ))}
            </Stack>
          )}
        </Stack>
      )}

      {pending && d && (
        <ConfirmDialog
          open
          title={ACTIONS[pending].title}
          description={ACTIONS[pending].text(d.email)}
          confirmText={ACTIONS[pending].confirm}
          danger={pending !== 'unlock'}
          loading={mutation.isPending}
          onConfirm={run}
          onClose={() => setPending(null)}
        />
      )}
    </Drawer>
  );
};
