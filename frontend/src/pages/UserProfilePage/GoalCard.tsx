import { useState } from 'react';
import { Box, Button, LinearProgress, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import { FlagRounded, LocalFireDepartmentRounded } from '@mui/icons-material';
import { useStreak } from '../../queries/study';
import { useTokens } from '../../theme/tokens';
import { DailyGoalMenu } from '../../components/study/DailyGoalMenu';
import { QUESTIONS, days } from '../../components/study/study';
import { plural } from '../../utils/difficulty';
import { ProfileCard } from './common';

const DAY_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });

/** Цель на день, серия и полоска последних 14 дней. */
export const GoalCard = () => {
  const { c } = useTokens();
  const { data, isPending, isError } = useStreak();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);

  const goal = data?.daily_goal ?? null;
  const today = data?.today_count ?? 0;
  const done = goal !== null && today >= goal;

  return (
    <ProfileCard
      title="Цель и серия"
      action={
        data && (
          <Button size="small" startIcon={<FlagRounded fontSize="small" />} onClick={(e) => setAnchor(e.currentTarget)}>
            {goal ? 'Изменить цель' : 'Поставить цель'}
          </Button>
        )
      }
    >
      {isPending && <Skeleton variant="rounded" height={88} />}
      {isError && (
        <Typography variant="body2" color="text.secondary">
          Не удалось загрузить серию. Попробуйте обновить страницу.
        </Typography>
      )}
      {data && (
        <Stack spacing={2.25}>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0,1fr))' }, gap: 2 }}>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Сегодня
              </Typography>
              <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: done ? c.success : c.text }}>
                {goal ? `${today} из ${goal}` : today}
              </Typography>
              {goal ? (
                <LinearProgress
                  variant="determinate"
                  value={Math.min(100, (today / goal) * 100)}
                  aria-label={`Цель на день: ${today} из ${goal}`}
                  sx={{ mt: 0.75, height: 4, backgroundColor: c.surface2, '& .MuiLinearProgress-bar': { backgroundColor: done ? c.success : c.accent } }}
                />
              ) : (
                <Typography variant="caption" color="text.secondary">
                  {plural(today, QUESTIONS)} оценено, цели нет
                </Typography>
              )}
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Серия
              </Typography>
              <Stack direction="row" alignItems="center" spacing={0.5}>
                <LocalFireDepartmentRounded sx={{ color: data.active_today ? c.accent : c.textSubtle }} />
                <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{days(data.streak)}</Typography>
              </Stack>
              {!data.active_today && data.streak > 0 && (
                <Typography variant="caption" color="text.secondary">
                  оцените вопрос сегодня, чтобы продолжить
                </Typography>
              )}
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Лучшая серия
              </Typography>
              <Typography sx={{ fontSize: '1.375rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{days(data.best_streak)}</Typography>
            </Box>
          </Box>

          <Box>
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>
              Последние 14 дней
            </Typography>
            <Stack direction="row" spacing={0.5} role="list" aria-label="Активность за 14 дней">
              {data.days.map((d) => {
                const reached = goal !== null && d.count >= goal;
                const label = `${DAY_FMT.format(new Date(`${d.date}T00:00:00Z`))}: ${d.count} ${plural(d.count, QUESTIONS)}`;
                return (
                  <Tooltip key={d.date} title={label}>
                    <Box
                      role="listitem"
                      tabIndex={0}
                      aria-label={label}
                      sx={{
                        flex: 1,
                        maxWidth: 28,
                        height: 22,
                        borderRadius: '5px',
                        bgcolor: d.count === 0 ? c.surface2 : reached ? c.success : c.accent,
                        opacity: d.count === 0 || reached ? 1 : 0.35 + Math.min(0.65, d.count / Math.max(goal ?? 5, 1)),
                        '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
                      }}
                    />
                  </Tooltip>
                );
              })}
            </Stack>
          </Box>
          <Typography variant="caption" color="text.secondary">
            Серия — дни подряд, когда вы оценили хотя бы один вопрос. День считается по Москве.
          </Typography>
        </Stack>
      )}
      <DailyGoalMenu anchorEl={anchor} onClose={() => setAnchor(null)} goal={goal} />
    </ProfileCard>
  );
};
