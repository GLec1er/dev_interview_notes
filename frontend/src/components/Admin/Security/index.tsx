import { useMemo, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CheckCircleOutline as OkIcon,
  ContentCopy as CopyIcon,
  ErrorOutline as CriticalIcon,
  InfoOutlined as InfoIcon,
  WarningAmberOutlined as WarningIcon,
} from '@mui/icons-material';
import { getApiErrorMessage } from '../../../lib/apiError';
import { ADMIN_PAGE_SIZES, useAdminUsers, useDebouncedValue } from '../../../queries/admin';
import {
  isUnreviewed,
  useAdminOverview,
  useReviewSecurity,
  useMfaDisable,
  useMfaEnable,
  useMfaSetup,
  useMfaStatus,
  useSecurityEvents,
  type MfaSetup,
  type Severity,
} from '../../../queries/adminMonitor';
import { radius, useTokens } from '../../../theme/tokens';
import { EmptyState, SearchInput } from '../../ui';
import { SectionHeader } from '../common';
import { QrCode } from './QrCode';
import { EVENT_LABELS, eventDetails, eventLabel, formatDateTime, relativeTime, severitySx, shortUserAgent } from './labels';

const Card = ({ title, children }: { title: string; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650, mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
};

const groupSecret = (s: string) => s.replace(/(.{4})/g, '$1 ').trim();

const CodeForm = ({ label, submitLabel, pending, onSubmit }: { label: string; submitLabel: string; pending: boolean; onSubmit: (code: string) => void }) => {
  const [code, setCode] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.length === 6) onSubmit(code);
  };
  return (
    <Stack component="form" direction={{ xs: 'column', sm: 'row' }} spacing={1.5} onSubmit={submit} sx={{ mt: 1.5 }}>
      <TextField
        size="small"
        label={label}
        value={code}
        autoComplete="one-time-code"
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        slotProps={{ htmlInput: { inputMode: 'numeric', 'aria-label': label } }}
        sx={{ maxWidth: 220 }}
      />
      <Button type="submit" variant="contained" disabled={code.length !== 6} loading={pending}>
        {submitLabel}
      </Button>
    </Stack>
  );
};

/** 2FA текущего администратора: выпуск секрета, подтверждение кодом, выключение. */
const MyMfaCard = () => {
  const { c } = useTokens();
  const status = useMfaStatus();
  const setup = useMfaSetup();
  const enable = useMfaEnable();
  const disable = useMfaDisable();
  const [secret, setSecret] = useState<MfaSetup | null>(null);
  const [copied, setCopied] = useState(false);
  const error = setup.error ?? enable.error ?? disable.error;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* буфер обмена недоступен — секрет виден на экране */
    }
  };

  if (status.isPending) return <Skeleton variant="rounded" height={140} />;
  const enabled = status.data?.enabled;

  return (
    <Card title="Двухфакторная защита моего аккаунта">
      {error && (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {getApiErrorMessage(error, 'Не получилось')}
        </Alert>
      )}
      {enabled ? (
        <>
          <Stack direction="row" spacing={1} alignItems="center">
            <OkIcon sx={{ color: c.success }} />
            <Typography variant="body2">
              Включена {status.data?.enabled_at ? `с ${formatDateTime(status.data.enabled_at)}` : ''}. При входе нужен код из приложения.
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Чтобы выключить, введите текущий код. Все остальные сессии будут завершены.
          </Typography>
          <CodeForm label="Код из приложения" submitLabel="Выключить 2FA" pending={disable.isPending} onSubmit={(code) => disable.mutate(code)} />
        </>
      ) : secret ? (
        <>
          <Typography variant="body2">
            1. Отсканируйте QR-код приложением-аутентификатором (Google Authenticator, Яндекс Ключ, 1Password, Bitwarden):
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems={{ xs: 'flex-start', sm: 'center' }} sx={{ my: 1.5 }}>
            <QrCode value={secret.otpauth_uri} label="QR-код для приложения-аутентификатора" />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" color="text.secondary">
                Не сканируется — добавьте аккаунт вручную по секрету:
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ my: 1 }}>
                <Box
                  component="code"
                  data-testid="mfa-secret"
                  sx={{ px: 1.5, py: 1, borderRadius: `${radius.md}px`, backgroundColor: c.surface2, fontSize: 15, letterSpacing: '0.08em', wordBreak: 'break-all' }}
                >
                  {groupSecret(secret.secret)}
                </Box>
                <Tooltip title={copied ? 'Скопировано' : 'Скопировать'}>
                  <IconButton aria-label="Скопировать секрет" onClick={() => copy(secret.secret)}>
                    <CopyIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                С телефона —{' '}
                <Link href={secret.otpauth_uri} underline="hover">
                  открыть в приложении
                </Link>
                . Тип: по времени (TOTP), 6 цифр, 30 секунд.
              </Typography>
            </Box>
          </Stack>
          <Typography variant="body2" sx={{ mt: 2 }}>
            2. Введите код, который показывает приложение:
          </Typography>
          <CodeForm label="Код из приложения" submitLabel="Включить 2FA" pending={enable.isPending} onSubmit={(code) => enable.mutate(code, { onSuccess: () => setSecret(null) })} />
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.5 }}>
            Потеряли телефон — 2FA может сбросить другой администратор (карточка пользователя) или скрипт на сервере:{' '}
            <code>python -m app.scripts.reset_mfa email</code>.
          </Typography>
        </>
      ) : (
        <>
          <Stack direction="row" spacing={1} alignItems="flex-start">
            <WarningIcon sx={{ color: c.warning }} />
            <Typography variant="body2">
              Выключена. Если пароль утечёт, злоумышленник получит полный доступ к админке. С 2FA для входа нужен ещё код с вашего телефона.
            </Typography>
          </Stack>
          <Button variant="contained" sx={{ mt: 2 }} loading={setup.isPending} onClick={() => setup.mutate(undefined, { onSuccess: setSecret })}>
            Настроить 2FA
          </Button>
        </>
      )}
    </Card>
  );
};

const AdminsMfaCard = () => {
  const { c } = useTokens();
  const admins = useAdminUsers({ page: 1, limit: 100, status: 'admins' });
  const items = admins.data?.items ?? [];
  return (
    <Card title="Администраторы">
      {admins.isPending && <Skeleton variant="rounded" height={60} />}
      <Stack spacing={1}>
        {items.map((u) => (
          <Stack key={u.id} direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
            {u.mfa_enabled ? <OkIcon fontSize="small" sx={{ color: c.success }} /> : <WarningIcon fontSize="small" sx={{ color: c.warning }} />}
            <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
              {u.first_name} {u.last_name} · {u.email}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
              {u.mfa_enabled ? '2FA' : 'без 2FA'} · {u.is_active ? `был(а) ${relativeTime(u.last_seen_at)}` : 'заблокирован'}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Card>
  );
};

const SEVERITY: Record<Severity, { label: string; color: 'default' | 'warning' | 'error'; icon: ReactElement }> = {
  info: { label: 'инфо', color: 'default', icon: <InfoIcon /> },
  warning: { label: 'внимание', color: 'warning', icon: <WarningIcon /> },
  critical: { label: 'критично', color: 'error', icon: <CriticalIcon /> },
};

const PERIODS = [
  { value: '', label: 'Всё время' },
  { value: '24h', label: '24 часа' },
  { value: '7d', label: '7 дней' },
  { value: '30d', label: '30 дней' },
];

const sinceOf = (period: string) => {
  const hours = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 }[period];
  return hours ? new Date(Date.now() - hours * 3_600_000).toISOString() : undefined;
};

const EventsLog = () => {
  const { c } = useTokens();
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(ADMIN_PAGE_SIZES[1]);
  const [eventType, setEventType] = useState('');
  const [severity, setSeverity] = useState<Severity | ''>('');
  const [period, setPeriod] = useState('');
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 300);
  // since считается один раз на выбор периода: иначе ключ запроса менялся бы на каждом рендере
  const since = useMemo(() => sinceOf(period), [period]);
  const filtersKey = `${eventType}|${severity}|${period}|${q}`;
  const [lastKey, setLastKey] = useState(filtersKey);
  if (lastKey !== filtersKey) {
    setLastKey(filtersKey);
    setPage(1);
  }
  const events = useSecurityEvents({ page, limit, eventType, severity, q, since });
  const items = events.data?.items ?? [];
  const overview = useAdminOverview();
  const review = useReviewSecurity();
  const reviewedAt = overview.data?.security_reviewed_at;
  const unreviewed = overview.data?.critical_unreviewed ?? 0;

  return (
    <Card title="Журнал событий безопасности">
      {overview.data && (
        <Alert
          severity={unreviewed > 0 ? 'error' : 'success'}
          sx={{ mb: 2 }}
          action={
            unreviewed > 0 ? (
              <Button color="inherit" size="small" variant="outlined" loading={review.isPending} onClick={() => review.mutate()}>
                Отметить просмотренными
              </Button>
            ) : undefined
          }
        >
          {unreviewed > 0
            ? `Новых критических событий: ${unreviewed}. Они помечены «новое»; после отметки счётчик на «Обзоре» обнулится, журнал не изменится.`
            : reviewedAt
              ? `Новых критических событий нет. Последний просмотр — ${formatDateTime(reviewedAt)}.`
              : 'Критических событий нет.'}
        </Alert>
      )}
      {review.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {getApiErrorMessage(review.error, 'Не удалось отметить события просмотренными')}
        </Alert>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <SearchInput value={search} onChange={setSearch} placeholder="Email или IP" />
        </Box>
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel id="sec-type">Событие</InputLabel>
          <Select labelId="sec-type" label="Событие" value={eventType} onChange={(e) => setEventType(e.target.value)}>
            <MenuItem value="">Все</MenuItem>
            {Object.entries(EVENT_LABELS).map(([k, v]) => (
              <MenuItem key={k} value={k}>
                {v}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel id="sec-sev">Важность</InputLabel>
          <Select labelId="sec-sev" label="Важность" value={severity} onChange={(e) => setSeverity(e.target.value as Severity | '')}>
            <MenuItem value="">Любая</MenuItem>
            <MenuItem value="critical">Критично</MenuItem>
            <MenuItem value="warning">Внимание</MenuItem>
            <MenuItem value="info">Инфо</MenuItem>
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 130 }}>
          <InputLabel id="sec-period">Период</InputLabel>
          <Select labelId="sec-period" label="Период" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {PERIODS.map((p) => (
              <MenuItem key={p.value} value={p.value}>
                {p.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Stack>

      {events.isError && <Alert severity="error">Не удалось загрузить журнал.</Alert>}
      {events.data && items.length === 0 ? (
        <EmptyState title="Событий нет" description="Под выбранные фильтры ничего не попало." />
      ) : (
        <TableContainer>
          <Table size="small" aria-label="События безопасности">
            <TableHead>
              <TableRow>
                <TableCell>Когда</TableCell>
                <TableCell>Событие</TableCell>
                <TableCell>Пользователь</TableCell>
                <TableCell>IP · браузер</TableCell>
                <TableCell>Подробности</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {events.isPending &&
                Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={5}>
                      <Skeleton />
                    </TableCell>
                  </TableRow>
                ))}
              {items.map((e) => {
                const sev = SEVERITY[e.severity] ?? SEVERITY.info;
                return (
                  <TableRow key={e.id} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title={formatDateTime(e.created_at)}>
                        <span>{relativeTime(e.created_at)}</span>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.75} alignItems="center">
                        <Chip size="small" variant="outlined" color={sev.color} icon={sev.icon} label={eventLabel(e.event_type)} sx={severitySx(c, e.severity)} />
                        {e.severity === 'critical' && overview.data && isUnreviewed(e.created_at, reviewedAt) && (
                          <Chip size="small" color="error" label="новое" sx={severitySx(c, 'critical', true)} />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.email ?? '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title={e.user_agent ?? ''}>
                        <span>
                          <Box component="span" sx={{ fontFamily: 'monospace' }}>
                            {e.ip ?? '—'}
                          </Box>{' '}
                          · {shortUserAgent(e.user_agent)}
                        </span>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ color: 'text.secondary' }}>{eventDetails(e.details)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <TablePagination
        component="div"
        count={events.data?.total ?? 0}
        page={page - 1}
        onPageChange={(_, p) => setPage(p + 1)}
        rowsPerPage={limit}
        rowsPerPageOptions={ADMIN_PAGE_SIZES}
        onRowsPerPageChange={(e) => {
          setLimit(Number(e.target.value));
          setPage(1);
        }}
        labelRowsPerPage="На странице"
        labelDisplayedRows={({ from, to, count }) => `${from}–${to} из ${count}`}
      />
    </Card>
  );
};

const PROTECTIONS = [
  'Пароли — argon2id, блокировка аккаунта после 5 неудачных попыток, лимиты запросов на вход',
  'Токены только в httpOnly-куках; смена пароля, 2FA и «Разлогинить везде» отзывают все сессии',
  'Изменяющие запросы с чужим Origin отклоняются (защита от CSRF)',
  'Каждое действие админа пишется в журнал с IP и браузером; журналы нельзя изменить или удалить',
  'Вход администратора с нового IP — событие в журнале и письмо на почту',
];

export const AdminSecurity = () => (
  <Box>
    <SectionHeader title="Безопасность" count="2FA, журнал входов и подозрительных действий" />
    <Stack spacing={2}>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, alignItems: 'start' }}>
        <MyMfaCard />
        <Stack spacing={2}>
          <AdminsMfaCard />
          <Card title="Что уже защищено">
            <Stack component="ul" spacing={0.75} sx={{ m: 0, pl: 2.5 }}>
              {PROTECTIONS.map((p) => (
                <Typography key={p} component="li" variant="body2" color="text.secondary">
                  {p}
                </Typography>
              ))}
            </Stack>
          </Card>
        </Stack>
      </Box>
      <EventsLog />
    </Stack>
  </Box>
);
