import React, { useState, type ReactElement } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  AdminPanelSettingsOutlined as AdminIcon,
  AutoAwesomeOutlined as AIIcon,
  CreditCardOutlined as PaymentIcon,
  FavoriteBorder as FavoriteIcon,
  FeedbackOutlined as FeedbackIcon,
  KeyOutlined as ResetIcon,
  LoginOutlined as LoginIcon,
  LogoutOutlined as LogoutIcon,
  PersonAddAltOutlined as RegisterIcon,
  QuizOutlined as AttemptIcon,
  StickyNote2Outlined as NoteIcon,
  Timeline as TimelineIcon,
  WorkOutline as MockIcon,
} from '@mui/icons-material';
import { ACTIVITY_KINDS, periodSince, useAdminActivity, type ActivityItem, type Period } from '../../../queries/adminLogs';
import { PERIODS, describeActivity, formatFull, formatRelative } from './format';
import { radius, useTokens, type Tokens } from '../../../theme/tokens';
import { EmptyState } from '../../ui';
import { SectionHeader } from '../common';

// ---------------------------------------------------------------- типы событий
type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'muted';

const KIND_META: Record<string, { label: string; icon: ReactElement; tone: Tone }> = {
  register: { label: 'Регистрация', icon: <RegisterIcon />, tone: 'success' },
  login_success: { label: 'Вход', icon: <LoginIcon />, tone: 'info' },
  logout: { label: 'Выход', icon: <LogoutIcon />, tone: 'muted' },
  password_reset_completed: { label: 'Сброс пароля', icon: <ResetIcon />, tone: 'warning' },
  attempt: { label: 'Оценка вопроса', icon: <AttemptIcon />, tone: 'accent' },
  favorite: { label: 'Избранное', icon: <FavoriteIcon />, tone: 'accent' },
  note: { label: 'Заметка', icon: <NoteIcon />, tone: 'accent' },
  ai_review: { label: 'ИИ-проверка', icon: <AIIcon />, tone: 'info' },
  mock_interview: { label: 'Собеседование', icon: <MockIcon />, tone: 'success' },
  payment: { label: 'Платёж', icon: <PaymentIcon />, tone: 'warning' },
  feedback: { label: 'Отзыв', icon: <FeedbackIcon />, tone: 'warning' },
  admin_action: { label: 'Действие админа', icon: <AdminIcon />, tone: 'danger' },
};

const toneColor = (c: Tokens['c'], tone: Tone) =>
  ({ accent: c.accent, success: c.success, warning: c.warning, danger: c.danger, info: c.info, muted: c.textMuted })[tone];

// ---------------------------------------------------------------- компонент
interface AdminActivityProps {
  /** Показать только события одного пользователя (снимается крестиком на чипе). */
  userId?: string;
  /** Подпись для чипа пользователя (email или имя). */
  userLabel?: string;
  onClearUser?: () => void;
  onOpenUser?: (userId: string) => void;
  /** Без заголовка раздела (встраивание в карточку пользователя). */
  embedded?: boolean;
}

export const AdminActivity: React.FC<AdminActivityProps> = ({ userId, userLabel, onClearUser, onOpenUser, embedded }) => {
  const { c } = useTokens();
  const [kinds, setKinds] = useState<string[]>([]);
  const [period, setPeriod] = useState<Period>('7d');
  const [since] = useSinceFor(period);
  const query = useAdminActivity({ userId, kinds, since });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  const toggleKind = (kind: string) => setKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));

  return (
    <Box>
      {!embedded && (
        <SectionHeader
          title="Активность"
          count="Что делают пользователи: входы, оценки вопросов, ИИ-проверки, собеседования, платежи и действия админов."
        />
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ mb: 1.5 }}>
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <InputLabel id="activity-period">Период</InputLabel>
          <Select labelId="activity-period" label="Период" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {PERIODS.map((p) => (
              <MenuItem key={p.value} value={p.value}>
                {p.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        {userId && (
          <Chip
            label={`Пользователь: ${userLabel ?? userId}`}
            onDelete={onClearUser}
            color="primary"
            variant="outlined"
          />
        )}
        <Box sx={{ flex: 1 }} />
        <Typography variant="caption" color="text.secondary">
          {query.isFetching && !query.isFetchingNextPage ? 'Обновляется…' : query.dataUpdatedAt ? `Обновлено ${new Date(query.dataUpdatedAt).toLocaleTimeString('ru-RU')} · каждые 30 с` : ''}
        </Typography>
      </Stack>

      <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mb: 2 }} role="group" aria-label="Типы событий">
        {ACTIVITY_KINDS.map((kind) => {
          const meta = KIND_META[kind];
          const active = kinds.includes(kind);
          const color = toneColor(c, meta.tone);
          return (
            <Chip
              key={kind}
              size="small"
              icon={meta.icon}
              label={meta.label}
              onClick={() => toggleKind(kind)}
              aria-pressed={active}
              variant={active ? 'filled' : 'outlined'}
              sx={{
                '& .MuiChip-icon': { color, fontSize: 16 },
                ...(active && { backgroundColor: alpha(color, 0.16), borderColor: alpha(color, 0.4), color: c.text }),
              }}
            />
          );
        })}
        {kinds.length > 0 && <Chip size="small" label="Сбросить" variant="outlined" onClick={() => setKinds([])} />}
      </Stack>

      {query.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Не удалось загрузить активность. Попробуйте ещё раз.
        </Alert>
      )}

      {query.isPending ? (
        <Stack spacing={1}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} variant="rounded" height={56} />
          ))}
        </Stack>
      ) : items.length === 0 ? (
        <EmptyState compact icon={<TimelineIcon />} title="Событий нет" description="За выбранный период с такими фильтрами ничего не произошло." />
      ) : (
        <Box sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface, overflow: 'hidden' }}>
          {items.map((item, index) => (
            <ActivityRow key={`${item.at}-${item.kind}-${item.user_id}-${index}`} item={item} first={index === 0} onOpenUser={onOpenUser} />
          ))}
        </Box>
      )}

      {query.hasNextPage && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
          <Button variant="outlined" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage} startIcon={query.isFetchingNextPage ? <CircularProgress size={16} /> : undefined}>
            Показать ещё
          </Button>
        </Box>
      )}
    </Box>
  );
};

/** since пересчитывается только при смене периода: иначе ключ запроса менялся бы каждую минуту. */
const useSinceFor = (period: Period): [string | undefined] => {
  const [state, setState] = useState(() => ({ period, since: periodSince(period) }));
  if (state.period !== period) {
    const next = { period, since: periodSince(period) };
    setState(next);
    return [next.since];
  }
  return [state.since];
};

const ActivityRow = ({ item, first, onOpenUser }: { item: ActivityItem; first: boolean; onOpenUser?: (id: string) => void }) => {
  const { c } = useTokens();
  const meta = KIND_META[item.kind] ?? { label: item.kind, icon: <TimelineIcon />, tone: 'muted' as Tone };
  const color = toneColor(c, meta.tone);
  const { title, detail } = describeActivity(item);
  const userId = item.user_id;
  const userName = item.user_name || item.user_email || 'Удалённый пользователь';

  return (
    <Stack
      direction={{ xs: 'column', md: 'row' }}
      spacing={{ xs: 0.75, md: 2 }}
      alignItems={{ md: 'center' }}
      sx={{ px: 2, py: 1.25, borderTop: first ? 'none' : `1px solid ${c.border}` }}
    >
      <Tooltip title={formatFull(item.at)}>
        <Typography variant="caption" color="text.secondary" sx={{ width: { md: 96 }, flexShrink: 0, whiteSpace: 'nowrap' }}>
          {formatRelative(item.at)}
        </Typography>
      </Tooltip>
      <Box sx={{ width: { md: 170 }, flexShrink: 0 }}>
        <Chip
          size="small"
          icon={meta.icon}
          label={meta.label}
          sx={{ color, backgroundColor: alpha(color, 0.1), borderColor: alpha(color, 0.3), '& .MuiChip-icon': { color, fontSize: 16 } }}
        />
      </Box>
      <Box sx={{ width: { md: 220 }, flexShrink: 0, minWidth: 0 }}>
        {userId && onOpenUser ? (
          <Link component="button" type="button" variant="body2" onClick={() => onOpenUser(userId)} sx={{ fontWeight: 500, textAlign: 'left' }}>
            {userName}
          </Link>
        ) : (
          <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
            {userName}
          </Typography>
        )}
        {item.user_email && item.user_name && (
          <Typography variant="caption" color="text.secondary" component="div" noWrap>
            {item.user_email}
          </Typography>
        )}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {title && (
          <Typography variant="body2" noWrap title={title}>
            {title}
          </Typography>
        )}
        {detail && (
          <Typography variant="caption" color="text.secondary" component="div" noWrap title={detail}>
            {detail}
          </Typography>
        )}
      </Box>
    </Stack>
  );
};
