import { useMemo, useState, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Skeleton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ErrorOutline as CriticalIcon,
  GppMaybeOutlined as ShieldIcon,
  WarningAmberOutlined as WarningIcon,
} from '@mui/icons-material';
import { isUnreviewed, useAdminOverview, useReviewSecurity, useSecurityEvents, type DayPoint } from '../../../queries/adminMonitor';
import { radius, useTokens } from '../../../theme/tokens';
import { StatCard } from '../../ui';
import { SectionHeader } from '../common';
import { eventLabel, formatDateTime, relativeTime, severitySx } from '../Security/labels';

const METRICS: { key: keyof Omit<DayPoint, 'day'>; label: string; hint: string }[] = [
  { key: 'active_users', label: 'Активные', hint: 'Пользователи, которые входили, отвечали на вопросы, проходили ИИ-проверку или собеседование' },
  { key: 'attempts', label: 'Ответы', hint: 'Оценки вопросов («знаю / частично / не знаю»)' },
  { key: 'registrations', label: 'Регистрации', hint: 'Новые аккаунты' },
  { key: 'logins', label: 'Входы', hint: 'Успешные входы' },
  { key: 'failed_logins', label: 'Неудачные входы', hint: 'Неверный пароль, неизвестный email или код 2FA' },
];

const shortDay = (iso: string) => {
  const [, m, d] = iso.split('-');
  return `${Number(d)}.${m}`;
};

/** Столбики за 30 дней: одна серия, подсказка со значением на каждом столбике. */
const DailyBars = ({ series, metric, danger }: { series: DayPoint[]; metric: keyof Omit<DayPoint, 'day'>; danger: boolean }) => {
  const { c } = useTokens();
  const values = series.map((p) => p[metric]);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const color = danger ? c.danger : c.accent;
  const H = 160;
  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Всего за 30 дней: <b>{total}</b> · максимум за день: <b>{max === 1 && total === 0 ? 0 : max}</b>
      </Typography>
      <Box
        role="img"
        aria-label={`График за 30 дней, всего ${total}`}
        sx={{ position: 'relative', height: H, display: 'flex', alignItems: 'flex-end', gap: '2px', borderBottom: `1px solid ${c.border}` }}
      >
        {[0.5, 1].map((f) => (
          <Box key={f} sx={{ position: 'absolute', left: 0, right: 0, bottom: H * f, borderTop: `1px dashed ${c.border}`, opacity: 0.6 }} />
        ))}
        {series.map((p) => {
          const v = p[metric];
          return (
            <Tooltip key={p.day} title={`${shortDay(p.day)}: ${v}`} placement="top" arrow disableInteractive>
              <Box sx={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', cursor: 'default', '&:hover > div': { opacity: 1 } }}>
                <Box
                  sx={{
                    width: '100%',
                    height: v ? Math.max(3, (v / max) * (H - 8)) : 0,
                    backgroundColor: color,
                    opacity: 0.8,
                    borderRadius: '4px 4px 0 0',
                    transition: 'opacity 120ms',
                  }}
                />
              </Box>
            </Tooltip>
          );
        })}
      </Box>
      <Stack direction="row" justifyContent="space-between" sx={{ mt: 0.5 }}>
        {[series[0], series[Math.floor(series.length / 2)], series[series.length - 1]].map((p) =>
          p ? (
            <Typography key={p.day} variant="caption" color="text.secondary">
              {shortDay(p.day)}
            </Typography>
          ) : null,
        )}
      </Stack>
      <Box component="details" sx={{ mt: 1 }}>
        <Typography component="summary" variant="caption" color="text.secondary" sx={{ cursor: 'pointer' }}>
          Таблица значений
        </Typography>
        <Box component="table" sx={{ mt: 1, fontSize: 12, borderCollapse: 'collapse', '& td': { pr: 2, py: 0.25 } }}>
          <tbody>
            {series.map((p) => (
              <tr key={p.day}>
                <td>{p.day}</td>
                <td>{p[metric]}</td>
              </tr>
            ))}
          </tbody>
        </Box>
      </Box>
    </Box>
  );
};

const Panel = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5, gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
};

const grid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' } } as const;

export const AdminOverview = () => {
  const { c } = useTokens();
  const overview = useAdminOverview();
  const critical = useSecurityEvents({ page: 1, limit: 6, severity: 'critical' });
  const review = useReviewSecurity();
  const [metric, setMetric] = useState<keyof Omit<DayPoint, 'day'>>('active_users');
  const data = overview.data;
  const metricInfo = useMemo(() => METRICS.find((m) => m.key === metric)!, [metric]);

  if (overview.isError) return <Alert severity="error">Не удалось загрузить сводку. Попробуйте обновить страницу.</Alert>;

  return (
    <Box>
      <SectionHeader
        title="Обзор"
        count={data ? `Обновляется раз в минуту · ${formatDateTime(new Date(overview.dataUpdatedAt).toISOString())}` : undefined}
      />

      {data && data.admins_without_mfa > 0 && (
        <Alert
          severity="warning"
          icon={<ShieldIcon />}
          sx={{ mb: 2 }}
          action={
            <Button component={RouterLink} to="/admin/security" color="inherit" size="small">
              Включить 2FA
            </Button>
          }
        >
          {data.admins_without_mfa === 1 ? 'У одного администратора' : `У ${data.admins_without_mfa} администраторов`} не включена
          двухфакторная защита. Утечка пароля = полный доступ к админке.
        </Alert>
      )}
      {data && (data.critical_unreviewed > 0 || data.locked_accounts > 0) && (
        <Alert
          severity="error"
          icon={<CriticalIcon />}
          sx={{ mb: 2 }}
          action={
            data.critical_unreviewed > 0 ? (
              <Stack direction="row" spacing={1}>
                <Button component={RouterLink} to="/admin/security" color="inherit" size="small">
                  Смотреть
                </Button>
                <Button color="inherit" size="small" variant="outlined" loading={review.isPending} onClick={() => review.mutate()}>
                  Отметить просмотренными
                </Button>
              </Stack>
            ) : undefined
          }
        >
          {data.critical_unreviewed > 0 && `Новых критических событий безопасности: ${data.critical_unreviewed}. `}
          {data.locked_accounts > 0 && `Заблокированных после неудачных входов аккаунтов сейчас: ${data.locked_accounts}.`}
        </Alert>
      )}
      {review.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Не удалось отметить события просмотренными. Попробуйте ещё раз.
        </Alert>
      )}

      <Stack spacing={2}>
        <Box sx={grid}>
          {data ? (
            <>
              <StatCard label="Онлайн сейчас" value={data.online_now} hint={`за сутки ${data.active_24h} · за неделю ${data.active_7d}`} />
              <StatCard label="Пользователи" value={data.users_total} hint={`+${data.new_users_7d} за 7 дней · +${data.new_users_30d} за 30`} />
              <StatCard label="Ответов за сутки" value={data.attempts_24h} hint={`ИИ-проверок ${data.ai_reviews_24h} · собеседований за неделю ${data.mock_interviews_7d}`} />
              <StatCard label="Подписки" value={data.active_subscriptions} hint="активные сейчас" />
              <StatCard
                label="Неудачные входы (24ч)"
                value={data.failed_logins_24h}
                color={data.failed_logins_24h > 10 ? c.danger : undefined}
                icon={data.failed_logins_24h > 10 ? <WarningIcon /> : undefined}
                hint={`заблокировано аккаунтов: ${data.locked_accounts}`}
              />
              <StatCard
                label="Новые критические события"
                value={data.critical_unreviewed}
                color={data.critical_unreviewed > 0 ? c.danger : undefined}
                hint={`за 24ч всего: ${data.critical_events_24h}${data.security_reviewed_at ? ` · просмотрено ${relativeTime(data.security_reviewed_at)}` : ''}`}
              />
              <StatCard label="Действия админов (24ч)" value={data.admin_actions_24h} hint={`админов: ${data.admins}, без 2FA: ${data.admins_without_mfa}`} />
              <StatCard
                label="Непрочитанные отзывы"
                value={data.feedback_unread}
                hint={`заблокировано пользователей: ${data.users_blocked}`}
              />
            </>
          ) : (
            Array.from({ length: 8 }, (_, i) => <Skeleton key={i} variant="rounded" height={112} />)
          )}
        </Box>

        <Panel
          title={`${metricInfo.label} по дням`}
          action={
            <ToggleButtonGroup
              size="small"
              exclusive
              value={metric}
              onChange={(_, v) => v && setMetric(v)}
              aria-label="Метрика графика"
              sx={{ flexWrap: 'wrap' }}
            >
              {METRICS.map((m) => (
                <ToggleButton key={m.key} value={m.key} sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
                  {m.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          }
        >
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
            {metricInfo.hint}. Дни по московскому времени.
          </Typography>
          {data ? <DailyBars series={data.series} metric={metric} danger={metric === 'failed_logins'} /> : <Skeleton variant="rounded" height={180} />}
        </Panel>

        <Panel
          title="Последние критические события"
          action={
            <Button component={RouterLink} to="/admin/security" size="small">
              Весь журнал
            </Button>
          }
        >
          {critical.data && critical.data.items.length === 0 && (
            <Typography variant="body2" color="text.secondary">
              Критических событий нет.
            </Typography>
          )}
          <Stack spacing={1}>
            {critical.data?.items.map((e) => (
              <Stack key={e.id} direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                <Chip size="small" color="error" variant="outlined" label={eventLabel(e.event_type)} sx={severitySx(c, 'critical')} />
                {isUnreviewed(e.created_at, data?.security_reviewed_at) && <Chip size="small" color="error" label="новое" sx={severitySx(c, 'critical', true)} />}
                <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                  {e.email ?? '—'} {e.ip ? `· ${e.ip}` : ''}
                </Typography>
                <Tooltip title={formatDateTime(e.created_at)}>
                  <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                    {relativeTime(e.created_at)}
                  </Typography>
                </Tooltip>
              </Stack>
            ))}
          </Stack>
        </Panel>

        {data && (
          <Typography variant="caption" color="text.secondary">
            Вопросов: {data.questions_total}, опубликовано {data.questions_published}.
          </Typography>
        )}
      </Stack>
    </Box>
  );
};
