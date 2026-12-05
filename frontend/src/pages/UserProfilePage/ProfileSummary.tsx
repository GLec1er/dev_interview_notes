import { Link as RouterLink } from 'react-router-dom';
import { Avatar, Box, Chip, Divider, LinearProgress, Skeleton, Stack, Typography } from '@mui/material';
import type { User } from '../../types';
import { getInitials } from '../../components/ui';
import { useTokens } from '../../theme/tokens';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';
import { ProfileCard } from './common';
import type { CompletionStats } from './common';

const toPercent = (done: number, total: number) => (total > 0 ? Math.min((done / total) * 100, 100) : 0);

interface ProgressRowProps {
  label: string;
  done: number;
  total: number;
  color: string;
  dot?: boolean;
  strong?: boolean;
}

const ProgressRow = ({ label, done, total, color, dot, strong }: ProgressRowProps) => {
  const { c } = useTokens();
  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.75 }}>
        {dot && <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: color, flexShrink: 0 }} />}
        <Typography variant="body2" sx={{ fontWeight: strong ? 600 : 500, flex: 1, minWidth: 0 }}>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
          {done} из {total}
        </Typography>
      </Stack>
      <LinearProgress
        variant="determinate"
        value={toPercent(done, total)}
        aria-label={`${label}: ${done} из ${total}`}
        sx={{
          height: strong ? 6 : 4,
          backgroundColor: c.surface2,
          '& .MuiLinearProgress-bar': { backgroundColor: color },
        }}
      />
    </Box>
  );
};

type CountKey = 'easy_completed' | 'total_easy' | 'medium_completed' | 'total_medium' | 'hard_completed' | 'total_hard';

const DIFFICULTY_KEYS: Record<Difficulty, { done: CountKey & keyof CompletionStats; total: CountKey & keyof CompletionStats }> = {
  easy: { done: 'easy_completed', total: 'total_easy' },
  medium: { done: 'medium_completed', total: 'total_medium' },
  hard: { done: 'hard_completed', total: 'total_hard' },
};

interface ProfileSummaryProps {
  user: User;
  stats: CompletionStats | null;
  status: 'loading' | 'ready' | 'error';
}

export const ProfileSummary = ({ user, stats, status }: ProfileSummaryProps) => {
  const { c, difficulty } = useTokens();
  const fullName = `${user.first_name} ${user.last_name}`.trim() || user.email;

  return (
    <ProfileCard>
      <Stack direction="row" spacing={2} alignItems="center">
        <Avatar
          src={user.avatar_url || undefined}
          alt={fullName}
          sx={{ width: 64, height: 64, fontSize: '1.25rem', border: `1px solid ${c.border}` }}
        >
          {getInitials(user.first_name, user.last_name, user.email)}
        </Avatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" component="p" sx={{ lineHeight: 1.3, overflowWrap: 'anywhere' }}>
            {fullName}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
            {user.email}
          </Typography>
        </Box>
      </Stack>

      {(user.is_admin || user.last_login) && (
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1 }}>
          {user.is_admin && (
            <Chip
              label="Администратор"
              size="small"
              sx={{ backgroundColor: c.accentSoft, borderColor: c.accentBorder, color: c.accent }}
            />
          )}
          {user.last_login && (
            <Typography variant="caption" color="text.secondary">
              Последний вход: {new Date(user.last_login).toLocaleString('ru-RU')}
            </Typography>
          )}
        </Stack>
      )}

      <Divider sx={{ my: 2.5 }} />

      <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ mb: 2 }}>
        <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 600 }}>
          Прогресс
        </Typography>
        {stats && (
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            готовность {(stats.readiness ?? 0).toFixed(1)}%
          </Typography>
        )}
      </Stack>

      {status === 'loading' && (
        <Stack spacing={2}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} variant="rounded" height={28} />
          ))}
        </Stack>
      )}

      {status === 'error' && (
        <Typography variant="body2" color="text.secondary">
          Не удалось загрузить статистику. Попробуйте обновить страницу.
        </Typography>
      )}

      {status === 'ready' && stats && (
        <Stack spacing={2}>
          <ProgressRow label="Всего" done={stats.total_completed} total={stats.total} color={c.text} strong />
          {(stats.total_partial > 0 || stats.total_failed > 0) && (
            <Typography variant="caption" color="text.secondary" sx={{ mt: '-8px !important' }}>
              Засчитаны только вопросы с отметкой «Прошёл». Частично: {stats.total_partial}, не прошёл: {stats.total_failed}
            </Typography>
          )}
          {(stats.due_count ?? 0) > 0 && (
            <Typography
              component={RouterLink}
              to="/questions?status=due"
              variant="caption"
              sx={{ mt: '-8px !important', color: c.accent, fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
            >
              Пора повторить сегодня: {stats.due_count} →
            </Typography>
          )}
          {DIFFICULTIES.map((d) => (
            <ProgressRow
              key={d}
              label={DIFFICULTY_LABELS[d]}
              done={stats[DIFFICULTY_KEYS[d].done]}
              total={stats[DIFFICULTY_KEYS[d].total]}
              color={difficulty[d].fg}
              dot
            />
          ))}
        </Stack>
      )}
    </ProfileCard>
  );
};
