import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Box, Skeleton, Stack, Tooltip, Typography, alpha } from '@mui/material';
import { TrendingDownRounded, TrendingFlatRounded, TrendingUpRounded } from '@mui/icons-material';
import { useActivity, useStreak } from '../../queries/study';
import { useTokens } from '../../theme/tokens';
import { QUESTIONS } from '../../components/study/study';
import { plural } from '../../utils/difficulty';
import type { ActivityDay } from '../../types';
import { ProfileCard } from './common';
import { buildWeeks, heatLevel, monthLabels, periodSummary, weeklyTotals } from './activity';

const CELL = 13;
const GAP = 3;
const DAY_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
const WEEK_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const WEEK_SHORT = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const fmtDay = (d: string) => DAY_FMT.format(new Date(`${d}T00:00:00Z`));
const fmtWeek = (d: string) => WEEK_FMT.format(new Date(`${d}T00:00:00Z`)).replace('.', '');
const fmtWeekShort = (d: string) => WEEK_SHORT.format(new Date(`${d}T00:00:00Z`));
const WEEKDAYS = ['Пн', '', 'Ср', '', 'Пт', '', ''];

const dayLabel = (d: ActivityDay) => {
  if (d.count === 0) return `${fmtDay(d.date)}: без оценок`;
  const parts = [d.passed && `прошёл ${d.passed}`, d.partial && `частично ${d.partial}`, d.failed && `не прошёл ${d.failed}`].filter(Boolean);
  return `${fmtDay(d.date)}: ${d.count} ${plural(d.count, QUESTIONS)} (${parts.join(', ')})`;
};

const Metric = ({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) => (
  <Box sx={{ minWidth: 0 }}>
    <Typography variant="caption" color="text.secondary" component="div">
      {label}
    </Typography>
    <Typography sx={{ fontSize: '1.25rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>{value}</Typography>
    {hint && (
      <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.35 }}>
        {hint}
      </Typography>
    )}
  </Box>
);

/** Аналитика занятий: ключевые цифры, тепловая карта за полгода и график по неделям. */
export const ActivityCard = () => {
  const { c } = useTokens();
  const { data, isPending, isError } = useActivity();
  const goal = useStreak().data?.daily_goal ?? null;
  const heatRef = useRef<HTMLDivElement>(null);

  // На узком экране карта прокручивается: показываем свежие недели, а не полугодовой давности
  useEffect(() => {
    const el = heatRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [data]);

  if (isPending) {
    return (
      <ProfileCard title="Активность">
        <Skeleton variant="rounded" height={220} />
      </ProfileCard>
    );
  }
  if (isError || !data) {
    return (
      <ProfileCard title="Активность">
        <Typography variant="body2" color="text.secondary">
          Не удалось загрузить аналитику. Попробуйте обновить страницу.
        </Typography>
      </ProfileCard>
    );
  }

  const weeks = buildWeeks(data.days);
  const today = data.days[data.days.length - 1]?.date;
  const months = monthLabels(weeks);
  const totals = weeklyTotals(data.days, 12);
  const max = Math.max(1, ...totals.map((w) => w.passed + w.partial + w.failed));
  const sum = periodSummary(data.days);
  const shades = [c.surface2, alpha(c.accent, 0.25), alpha(c.accent, 0.45), alpha(c.accent, 0.7), c.accent];
  const TrendIcon = sum.change === null || sum.change === 0 ? TrendingFlatRounded : sum.change > 0 ? TrendingUpRounded : TrendingDownRounded;
  const trendColor = sum.change === null || sum.change === 0 ? c.textSubtle : sum.change > 0 ? c.success : c.danger;

  return (
    <ProfileCard title="Активность">
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: 2,
          mb: 3,
        }}
      >
        <Metric
          label="За 7 дней"
          value={sum.week}
          hint={
            <Stack direction="row" alignItems="center" spacing={0.5} component="span">
              <TrendIcon sx={{ fontSize: 16, color: trendColor }} />
              <span>
                {sum.change === null ? `на прошлой неделе ${sum.prevWeek}` : `${sum.change > 0 ? '+' : ''}${sum.change}% к прошлой неделе`}
              </span>
            </Stack>
          }
        />
        <Metric label="Активных дней" value={`${sum.activeDays30} из 30`} hint={`всего ${data.active_days}`} />
        <Metric
          label="Доля «Прошёл»"
          value={sum.passRate30 === null ? '—' : `${sum.passRate30}%`}
          hint="среди оценок за 30 дней"
        />
        <Metric label="Всего оценок" value={data.total_attempts} hint={`по ${data.rated_questions} ${plural(data.rated_questions, QUESTIONS)}`} />
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: { xs: 3, lg: 4 }, alignItems: 'flex-start' }}>
        {/* Тепловая карта */}
        <Box ref={heatRef} sx={{ flex: '0 0 auto', maxWidth: '100%', overflowX: 'auto' }}>
          <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 1 }}>
            Последние полгода
          </Typography>
          <Box sx={{ display: 'flex', gap: `${GAP}px` }}>
            <Box sx={{ display: 'grid', gridTemplateRows: `14px repeat(7, ${CELL}px)`, rowGap: `${GAP}px`, pr: 0.5 }} aria-hidden>
              <span />
              {WEEKDAYS.map((w, i) => (
                <Typography key={i} sx={{ fontSize: 10, lineHeight: `${CELL}px`, color: c.textSubtle }}>
                  {w}
                </Typography>
              ))}
            </Box>
            <Box
              role="img"
              aria-label={`Активность за полгода: ${data.days.filter((d) => d.count > 0).length} активных дней, ${data.days.reduce((s, d) => s + d.count, 0)} оценённых вопросов`}
              sx={{ display: 'flex', gap: `${GAP}px` }}
            >
              {weeks.map((week, wi) => (
                <Box key={wi} sx={{ display: 'grid', gridTemplateRows: `14px repeat(7, ${CELL}px)`, rowGap: `${GAP}px` }}>
                  <Typography aria-hidden sx={{ fontSize: 10, lineHeight: '14px', color: c.textSubtle, whiteSpace: 'nowrap', width: CELL, overflow: 'visible' }}>
                    {months[wi] ?? ''}
                  </Typography>
                  {week.map((cell, di) =>
                    cell ? (
                      <Tooltip key={di} title={dayLabel(cell)} disableInteractive>
                        <Box
                          sx={{
                            width: CELL,
                            height: CELL,
                            borderRadius: '3px',
                            bgcolor: shades[heatLevel(cell.count, goal)],
                            outline: cell.date === today ? `1px solid ${c.borderStrong}` : 'none',
                            outlineOffset: 1,
                          }}
                        />
                      </Tooltip>
                    ) : (
                      <Box key={di} sx={{ width: CELL, height: CELL }} />
                    ),
                  )}
                </Box>
              ))}
            </Box>
          </Box>
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 1, justifyContent: 'flex-end' }} aria-hidden>
            <Typography sx={{ fontSize: 10, color: c.textSubtle, mr: 0.5 }}>меньше</Typography>
            {shades.map((s, i) => (
              <Box key={i} sx={{ width: 10, height: 10, borderRadius: '2px', bgcolor: s }} />
            ))}
            <Typography sx={{ fontSize: 10, color: c.textSubtle, ml: 0.5 }}>{goal ? 'цель' : 'больше'}</Typography>
          </Stack>
        </Box>

        {/* По неделям */}
        <Box sx={{ flex: '1 1 320px', minWidth: 0 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }} useFlexGap flexWrap="wrap" columnGap={2}>
            <Typography variant="caption" color="text.secondary">
              Оценки по неделям
            </Typography>
            <Stack direction="row" spacing={1.5} aria-hidden>
              {[
                ['Прошёл', c.success],
                ['Частично', c.warning],
                ['Не прошёл', c.danger],
              ].map(([label, color]) => (
                <Stack key={label} direction="row" spacing={0.5} alignItems="center">
                  <Box sx={{ width: 8, height: 8, borderRadius: '2px', bgcolor: color }} />
                  <Typography sx={{ fontSize: 11, color: c.textMuted }}>{label}</Typography>
                </Stack>
              ))}
            </Stack>
          </Stack>
          <Box role="list" aria-label="Оценки по неделям" sx={{ display: 'flex', alignItems: 'flex-end', gap: { xs: '4px', sm: '8px' }, height: 132, borderBottom: `1px solid ${c.border}` }}>
            {totals.map((w) => {
              const graded = w.passed + w.partial + w.failed;
              const label = `Неделя с ${fmtWeek(w.start)}: ${w.total} ${plural(w.total, QUESTIONS)}, активных дней ${w.activeDays}. Прошёл ${w.passed}, частично ${w.partial}, не прошёл ${w.failed}`;
              return (
                <Tooltip key={w.start} title={label} disableInteractive>
                  <Box role="listitem" aria-label={label} tabIndex={0} sx={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 } }}>
                    {graded === 0 ? (
                      <Box sx={{ height: 2, bgcolor: c.surface2, borderRadius: 1 }} />
                    ) : (
                      <Box sx={{ height: `${(graded / max) * 100}%`, minHeight: 4, display: 'flex', flexDirection: 'column', borderRadius: '4px 4px 0 0', overflow: 'hidden' }}>
                        <Box sx={{ flex: w.failed, bgcolor: c.danger }} />
                        <Box sx={{ flex: w.partial, bgcolor: c.warning }} />
                        <Box sx={{ flex: w.passed, bgcolor: c.success }} />
                      </Box>
                    )}
                  </Box>
                </Tooltip>
              );
            })}
          </Box>
          <Box sx={{ display: 'flex', gap: { xs: '4px', sm: '8px' }, mt: 0.5 }} aria-hidden>
            {totals.map((w, i) => (
              <Typography key={w.start} sx={{ flex: 1, fontSize: 10, color: c.textSubtle, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                {i % 2 === totals.length % 2 ? fmtWeekShort(w.start) : ''}
              </Typography>
            ))}
          </Box>
          {data.total_attempts === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Здесь появится график, когда вы оцените первые вопросы: «Прошёл», «Частично» или «Не прошёл».
            </Typography>
          )}
        </Box>
      </Box>
    </ProfileCard>
  );
};
