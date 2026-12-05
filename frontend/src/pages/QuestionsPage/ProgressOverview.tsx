import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, ButtonBase, CircularProgress, Skeleton, Stack, Tooltip, Typography } from '@mui/material';
import { ArrowForward, EventRepeatRounded, ShuffleRounded } from '@mui/icons-material';
import type { Question } from '../../types';
import { useTokens } from '../../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../../utils/difficulty';
import type { Status } from './urlState';
import { StreakStrip } from '../../components/study/StreakStrip';

export interface MasterySummary {
  total: number;
  passed: number;
  partial: number;
  failed: number;
  /** Готовность, %: оценки с учётом забывания (считает сервер). */
  readiness: number;
  /** Пора повторить сегодня. */
  due: number;
}

interface ProgressOverviewProps {
  /** «Все вопросы» или название выбранного раздела. */
  scope: string;
  summary: MasterySummary | null;
  status: Status;
  onStatusSelect: (status: Status) => void;
  next: Question | null;
  nextLoading: boolean;
  /** false — блок «Следующий вопрос» не показываем (например, фильтр «Знаю»). */
  showNext: boolean;
  /** Следующий вопрос взят из очереди «На сегодня». */
  nextIsDue: boolean;
  onRandom: () => void;
  randomDisabled: boolean;
  randomLoading: boolean;
}

const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

export const ProgressOverview = ({
  scope,
  summary,
  status,
  onStatusSelect,
  next,
  nextLoading,
  showNext,
  nextIsDue,
  onRandom,
  randomDisabled,
  randomLoading,
}: ProgressOverviewProps) => {
  const { c, mode } = useTokens();
  const review = summary ? summary.partial + summary.failed : 0;
  const fresh = summary ? Math.max(0, summary.total - summary.passed - review) : 0;
  const rawPercent = summary?.readiness ?? 0;
  // 2 из 1100 — это не «0%»: до 10% показываем один знак после запятой
  const percent = rawPercent > 0 && rawPercent < 10 ? rawPercent.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) : String(Math.round(rawPercent));
  const due = summary?.due ?? 0;
  const dueActive = status === 'due';

  const legend: Array<{ value: Exclude<Status, '' | 'todo'>; label: string; count: number; color: string; hint: string }> = [
    { value: 'done', label: 'Знаю', count: summary?.passed ?? 0, color: c.success, hint: 'Отмечены как «Прошёл»' },
    { value: 'review', label: 'Слабые', count: review, color: c.warning, hint: '«Частично» и «Не прошёл»' },
    { value: 'new', label: 'Не начаты', count: fresh, color: c.textSubtle, hint: 'Без отметки' },
  ];

  const segments = summary
    ? [
        { key: 'passed', value: summary.passed, color: c.success },
        { key: 'partial', value: summary.partial, color: c.warning },
        { key: 'failed', value: summary.failed, color: c.danger },
      ]
    : [];

  const nextColors = getDifficultyColors(next?.difficulty, mode);

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', md: showNext ? 'minmax(0,1.1fr) minmax(0,1fr)' : '1fr' },
        border: `1px solid ${c.border}`,
        borderRadius: '10px',
        overflow: 'hidden',
        bgcolor: c.panel,
      }}
    >
      <Box sx={{ p: { xs: 2, sm: 2.5 }, minWidth: 0 }}>
        <Stack direction="row" alignItems="baseline" justifyContent="space-between" gap={1} sx={{ mb: 1.25 }}>
          <Typography sx={{ fontSize: '.75rem', fontWeight: 650, color: c.textMuted, textTransform: 'uppercase', letterSpacing: '.06em' }} noWrap>
            Готовность · {scope}
          </Typography>
          {summary && (
            <Typography sx={{ fontSize: '.75rem', color: c.textMuted, flexShrink: 0 }}>
              знаю {summary.passed} из {summary.total}
            </Typography>
          )}
        </Stack>

        {summary ? (
          <>
            <Stack direction="row" alignItems="center" gap={1.5}>
              <Tooltip
                describeChild
                title="«Прошёл» — 100%, «Частично» — 50%, «Не прошёл» — 0. Если не повторить вопрос в срок, его вес тает: вдвое за каждый пропущенный интервал."
              >
                <Typography
                  tabIndex={0}
                  aria-label={`Готовность ${percent}%`}
                  sx={{ fontSize: { xs: '1.75rem', sm: '2rem' }, fontWeight: 750, lineHeight: 1, fontVariantNumeric: 'tabular-nums', cursor: 'help' }}
                >
                  {percent}%
                </Typography>
              </Tooltip>
              <Box
                role="img"
                aria-label={`Знаю ${summary.passed}, частично ${summary.partial}, не прошёл ${summary.failed}, не начаты ${fresh}`}
                sx={{ flex: 1, display: 'flex', height: 8, borderRadius: 99, overflow: 'hidden', bgcolor: c.track, minWidth: 0 }}
              >
                {segments.map((s) =>
                  s.value > 0 ? <Box key={s.key} sx={{ width: `${pct(s.value, summary.total)}%`, minWidth: 3, bgcolor: s.color, transition: 'width .3s ease' }} /> : null,
                )}
              </Box>
            </Stack>
            <Stack direction="row" gap={0.75} flexWrap="wrap" sx={{ mt: 1.75 }}>
              {due > 0 && (
                <Tooltip describeChild title={dueActive ? 'Показать все' : 'Срок повторения наступил: ответьте ещё раз, пока не забылось'}>
                  <ButtonBase
                    onClick={() => onStatusSelect(dueActive ? '' : 'due')}
                    aria-pressed={dueActive}
                    sx={{
                      gap: 0.75,
                      px: 1.1,
                      py: 0.5,
                      borderRadius: 99,
                      fontSize: '.8rem',
                      fontWeight: 600,
                      color: dueActive ? c.onAccent : c.accent,
                      border: `1px solid ${c.accent}`,
                      bgcolor: dueActive ? c.accent : c.accentSoft,
                      transition: 'background-color .15s, color .15s',
                      '&:hover': { bgcolor: dueActive ? c.accentHover : c.surfaceHover },
                      '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                    }}
                  >
                    <EventRepeatRounded sx={{ fontSize: 15 }} />
                    На сегодня
                    <Box component="span" sx={{ fontWeight: 750, fontVariantNumeric: 'tabular-nums' }}>
                      {due}
                    </Box>
                  </ButtonBase>
                </Tooltip>
              )}
              {legend.map((item) => {
                const active = status === item.value;
                return (
                  <Tooltip key={item.value} describeChild title={active ? 'Показать все' : item.hint}>
                    <ButtonBase
                      onClick={() => onStatusSelect(active ? '' : item.value)}
                      aria-pressed={active}
                      sx={{
                        gap: 0.75,
                        px: 1.1,
                        py: 0.5,
                        borderRadius: 99,
                        fontSize: '.8rem',
                        color: active ? c.text : c.textMuted,
                        border: `1px solid ${active ? item.color : c.border}`,
                        bgcolor: active ? c.surfaceHover : 'transparent',
                        transition: 'border-color .15s, background-color .15s',
                        '&:hover': { borderColor: item.color },
                        '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                      }}
                    >
                      <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: item.color }} />
                      {item.label}
                      <Box component="span" sx={{ fontWeight: 700, color: c.text, fontVariantNumeric: 'tabular-nums' }}>
                        {item.count}
                      </Box>
                    </ButtonBase>
                  </Tooltip>
                );
              })}
            </Stack>
            <StreakStrip />
          </>
        ) : (
          <>
            <Skeleton variant="rounded" height={32} sx={{ borderRadius: 99 }} />
            <Skeleton variant="text" width="70%" sx={{ mt: 1.5 }} />
          </>
        )}
      </Box>

      {showNext && (
        <Box
          aria-busy={nextLoading}
          sx={{
            p: { xs: 2, sm: 2.5 },
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 1.5,
            borderTop: { xs: `1px solid ${c.border}`, md: 0 },
            borderLeft: { md: `1px solid ${c.border}` },
            background: `linear-gradient(135deg, ${c.accentSoft}, transparent 70%)`,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: '.75rem', fontWeight: 650, color: c.accent, textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.75 }}>
              {nextIsDue ? `Повторить сегодня · ${due}` : status === 'review' ? 'Повторить' : status === 'new' ? 'Начать' : 'Продолжить'}
            </Typography>
            {nextLoading ? (
              <Skeleton variant="text" width="85%" sx={{ fontSize: '1rem' }} />
            ) : next ? (
              <>
                <Typography
                  component={RouterLink}
                  to={`/questions/${next.slug}`}
                  sx={{
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    fontSize: '1rem',
                    fontWeight: 650,
                    lineHeight: 1.35,
                    color: c.text,
                    textDecoration: 'none',
                    overflowWrap: 'anywhere',
                    '&:hover': { color: c.accent },
                  }}
                >
                  {next.title}
                </Typography>
                <Stack direction="row" alignItems="center" gap={0.75} sx={{ mt: 0.5, fontSize: '.75rem', color: c.textMuted }}>
                  <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: nextColors.fg }} />
                  {getDifficultyLabel(next.difficulty)}
                  {next.category?.name && <Box component="span">· {next.category.name}</Box>}
                </Stack>
              </>
            ) : (
              <Typography sx={{ fontSize: '.9rem', color: c.textMuted }}>
                {dueActive ? 'На сегодня всё повторено. Следующие вопросы вернутся в свой срок.' : 'Здесь всё пройдено — загляните в другой раздел.'}
              </Typography>
            )}
          </Box>
          <Stack direction="row" gap={1} flexWrap="wrap">
            {next && !nextLoading && (
              <Button
                component={RouterLink}
                to={`/questions/${next.slug}`}
                variant="contained"
                endIcon={<ArrowForward sx={{ fontSize: 16 }} />}
                sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
              >
                Открыть
              </Button>
            )}
            {nextIsDue && !dueActive && (
              <Button variant="outlined" onClick={() => onStatusSelect('due')} startIcon={<EventRepeatRounded sx={{ fontSize: 18 }} />}>
                Все {due}
              </Button>
            )}
            <Button
              variant="outlined"
              onClick={onRandom}
              disabled={randomDisabled || randomLoading}
              startIcon={randomLoading ? <CircularProgress size={14} color="inherit" /> : <ShuffleRounded sx={{ fontSize: 18 }} />}
            >
              Случайный
            </Button>
          </Stack>
        </Box>
      )}
    </Box>
  );
};
