import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, LinearProgress, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import { ReplayRounded } from '@mui/icons-material';
import { useTokens } from '../../theme/tokens';
import { DIFFICULTIES, DIFFICULTY_LABELS } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';
import { ProfileCard } from './common';
import type { CompletionStats } from './common';

const toPercent = (done: number, total: number) => (total > 0 ? Math.min((done / total) * 100, 100) : 0);

type CountKey = 'easy_completed' | 'total_easy' | 'medium_completed' | 'total_medium' | 'hard_completed' | 'total_hard';
const DIFFICULTY_KEYS: Record<Difficulty, { done: CountKey; total: CountKey }> = {
  easy: { done: 'easy_completed', total: 'total_easy' },
  medium: { done: 'medium_completed', total: 'total_medium' },
  hard: { done: 'hard_completed', total: 'total_hard' },
};

interface ProgressCardProps {
  stats: CompletionStats | null;
  status: 'loading' | 'ready' | 'error';
}

/** Сводка: распределение оценок, прогресс по сложности и вопросы на повтор. */
export const ProgressCard = ({ stats, status }: ProgressCardProps) => {
  const { c, difficulty } = useTokens();

  return (
    <ProfileCard
      title="Прогресс"
      action={
        stats && (
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            готовность {(stats.readiness ?? 0).toFixed(1)}%
          </Typography>
        )
      }
    >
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

      {status === 'ready' && stats && (() => {
        const notStarted = Math.max(0, stats.total - stats.total_completed - stats.total_partial - stats.total_failed);
        const segments = [
          { label: 'Прошёл', value: stats.total_completed, color: c.success },
          { label: 'Частично', value: stats.total_partial, color: c.warning },
          { label: 'Не прошёл', value: stats.total_failed, color: c.danger },
          { label: 'Не начат', value: notStarted, color: c.surface2 },
        ];
        return (
          <Stack spacing={2.5}>
            <Box>
              <Stack direction="row" alignItems="baseline" justifyContent="space-between" sx={{ mb: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  Всего вопросов
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  знаю {stats.total_completed} из {stats.total}
                </Typography>
              </Stack>
              <Box
                role="img"
                aria-label={segments.map((s) => `${s.label}: ${s.value}`).join(', ')}
                sx={{ display: 'flex', height: 10, borderRadius: 5, overflow: 'hidden', bgcolor: c.surface2 }}
              >
                {segments.map((s) =>
                  s.value > 0 ? (
                    <Tooltip key={s.label} title={`${s.label}: ${s.value}`} disableInteractive>
                      <Box sx={{ flex: s.value, bgcolor: s.color, minWidth: 3 }} />
                    </Tooltip>
                  ) : null,
                )}
              </Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 2, rowGap: 0.5, mt: 1.25 }}>
                {segments.map((s) => (
                  <Stack key={s.label} direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: '2px', bgcolor: s.color, flexShrink: 0, border: s.color === c.surface2 ? `1px solid ${c.border}` : 'none' }} />
                    <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 0 }}>
                      {s.label}
                    </Typography>
                    <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                      {s.value}
                    </Typography>
                  </Stack>
                ))}
              </Box>
              <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1, lineHeight: 1.4 }}>
                «Знаю» — вопросы с отметкой «Прошёл». Готовность учитывает и частичные ответы, и то, давно ли вы повторяли.
              </Typography>
            </Box>

            <Stack spacing={1.75}>
              {DIFFICULTIES.map((d) => {
                const done = stats[DIFFICULTY_KEYS[d].done];
                const total = stats[DIFFICULTY_KEYS[d].total];
                return (
                  <Box key={d}>
                    <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.75 }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: difficulty[d].fg, flexShrink: 0 }} />
                      <Typography variant="body2" sx={{ fontWeight: 500, flex: 1 }}>
                        {DIFFICULTY_LABELS[d]}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                        {done} из {total} · {Math.round(toPercent(done, total))}%
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={toPercent(done, total)}
                      aria-label={`${DIFFICULTY_LABELS[d]}: ${done} из ${total}`}
                      sx={{ height: 5, backgroundColor: c.surface2, '& .MuiLinearProgress-bar': { backgroundColor: difficulty[d].fg } }}
                    />
                  </Box>
                );
              })}
            </Stack>

            {(stats.due_count ?? 0) > 0 && (
              <Button
                component={RouterLink}
                to="/questions?status=due"
                variant="outlined"
                startIcon={<ReplayRounded />}
                sx={{ alignSelf: 'flex-start' }}
              >
                Повторить сегодня: {stats.due_count}
              </Button>
            )}
          </Stack>
        );
      })()}
    </ProfileCard>
  );
};
