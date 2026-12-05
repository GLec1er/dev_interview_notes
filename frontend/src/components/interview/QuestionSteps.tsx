import { Box, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import { MASTERY_LABEL, useMasteryColor } from '../ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import type { MasteryLevel } from '../../types';
import { isAnswered, SELF_TO_LEVEL, type InterviewSession, type QuestionResult, aiScoreOf } from './session';

/** Больше шагов в ряд не помещается осмысленно: дальше только полоса прогресса. */
const MAX_STEPS = 30;

type StepState = MasteryLevel | 'answered' | 'empty';

const stateOf = (r: QuestionResult | undefined): StepState =>
  r?.self ? SELF_TO_LEVEL[r.self] : isAnswered(r) ? 'answered' : 'empty';

const stepLabel = (r: QuestionResult | undefined, state: StepState) => {
  if (state === 'empty') return 'ещё без ответа';
  if (state === 'answered') return 'есть ответ, не оценён';
  const how = r?.review
    ? `ИИ ${aiScoreOf(r)}/10`
    : r?.build?.score !== undefined
      ? `сборка ${r.build.score}/10`
      : r?.code?.score !== undefined
        ? `тесты ${r.code.score}/10`
      : r?.revealed
        ? 'подсмотрен эталон'
        : 'своя оценка';
  return `${MASTERY_LABEL[state].toLowerCase()} (${how})`;
};

interface QuestionStepsProps {
  plan: string[];
  session: InterviewSession | null;
  currentIndex: number;
  onOpen: (index: number) => void;
}

/**
 * Шаги собеседования: номер каждого вопроса, цвет — итог по нему, клик — перейти.
 * Под рядом — легенда, чтобы цвета не приходилось угадывать.
 */
export const QuestionSteps = ({ plan, session, currentIndex, onOpen }: QuestionStepsProps) => {
  const { c } = useTokens();
  const masteryColor = useMasteryColor();
  const total = plan.length;
  const states = plan.map((id) => stateOf(session?.results[id]));
  const touched = states.filter((s) => s !== 'empty').length;
  const showSteps = Boolean(session) && total > 1 && total <= MAX_STEPS;

  const look = (state: StepState) =>
    state === 'empty'
      ? { fg: c.textMuted, bg: 'transparent', border: c.borderStrong }
      : state === 'answered'
        ? { fg: c.accent, bg: c.accentSoft, border: c.accent }
        : { ...masteryColor(state), border: masteryColor(state).fg };

  const legend: { state: StepState; label: string }[] = [
    { state: 'passed', label: MASTERY_LABEL.passed },
    { state: 'partial', label: MASTERY_LABEL.partial },
    { state: 'failed', label: MASTERY_LABEL.failed },
    { state: 'answered', label: 'Без оценки' },
    { state: 'empty', label: 'Не начат' },
  ];

  return (
    <Box sx={{ mb: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={2} sx={{ mb: 1 }}>
        <Typography variant="body2" sx={{ color: c.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
          Вопрос {currentIndex + 1} из {total}
        </Typography>
        {session && (
          <Typography variant="caption" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            Отвечено: {touched} из {total}
          </Typography>
        )}
      </Stack>

      {!showSteps ? (
        <LinearProgress
          variant="determinate"
          value={((currentIndex + 1) / total) * 100}
          aria-label={`Вопрос ${currentIndex + 1} из ${total}`}
          sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
        />
      ) : (
        <>
          <Box component="ol" aria-label="Вопросы собеседования" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, m: 0, p: 0, listStyle: 'none' }}>
            {plan.map((id, i) => {
              const state = states[i];
              const current = i === currentIndex;
              const { fg, bg, border } = look(state);
              const text = `Вопрос ${i + 1}: ${stepLabel(session?.results[id], state)}`;
              return (
                <li key={id}>
                  <Tooltip title={text} arrow>
                    <Box
                      component="button"
                      type="button"
                      aria-label={text}
                      aria-current={current ? 'step' : undefined}
                      onClick={() => onOpen(i)}
                      sx={{
                        all: 'unset',
                        boxSizing: 'border-box',
                        cursor: 'pointer',
                        minWidth: 32,
                        height: 32,
                        px: 0.75,
                        display: 'grid',
                        placeItems: 'center',
                        borderRadius: `${radius.md}px`,
                        border: `1px ${state === 'empty' ? 'dashed' : 'solid'} ${border}`,
                        bgcolor: bg,
                        color: fg,
                        fontSize: '.8125rem',
                        fontWeight: current ? 750 : 550,
                        fontVariantNumeric: 'tabular-nums',
                        boxShadow: current ? `0 0 0 2px ${c.bg}, 0 0 0 4px ${c.text}` : 'none',
                        transition: 'transform .15s, box-shadow .15s',
                        '&:hover': { transform: 'translateY(-1px)' },
                        '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 },
                      }}
                    >
                      {i + 1}
                    </Box>
                  </Tooltip>
                </li>
              );
            })}
          </Box>
          <Stack direction="row" sx={{ mt: 1.25, flexWrap: 'wrap', columnGap: 2, rowGap: 0.5 }} aria-hidden>
            {legend.map(({ state, label }) => {
              const { bg, border } = look(state);
              return (
                <Stack key={state} direction="row" spacing={0.75} alignItems="center">
                  <Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: bg === 'transparent' ? 'transparent' : border, border: `1px ${state === 'empty' ? 'dashed' : 'solid'} ${border}` }} />
                  <Typography variant="caption" sx={{ color: c.textMuted }}>
                    {label}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>
        </>
      )}
    </Box>
  );
};
