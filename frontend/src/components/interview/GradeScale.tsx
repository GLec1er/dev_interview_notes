import { Box, Stack, Typography } from '@mui/material';
import { MasteryIcon } from '../ui/Mastery';
import { MASTERY_LABEL, MASTERY_LEVELS, useMasteryColor } from '../ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import type { MasteryLevel } from '../../types';
import { SELF_TO_LEVEL, type QuestionResult } from './session';

/** Что стоит за каждым уровнем: диапазон оценки ИИ и как его заработать. */
const SCALE: Record<MasteryLevel, { range: string; hint: string }> = {
  passed: { range: '8–10', hint: 'Полный ответ: суть, как устроено, пример' },
  partial: { range: '5–7', hint: 'Суть верна, но интервьюер копнул бы глубже' },
  failed: { range: '0–4', hint: 'Ошибки, пустой ответ или подсмотренный эталон' },
};

const HOW_TO = ['Суть в одной фразе', 'Как это устроено', 'Пример из практики', 'Подводные камни'];

const sourceOf = (result: QuestionResult | undefined) =>
  result?.review
    ? `Оценка ИИ: ${result.review.score}/10`
    : result?.build?.score !== undefined
      ? `Сборка: ${result.build.score}/10`
      : result?.revealed
      ? 'Подсмотрен эталон'
      : result?.self
        ? 'Своя оценка'
        : null;

/** Для конструктора шкала та же, но за баллом стоит сравнение с эталонной сборкой. */
const BUILD_SCALE: Record<MasteryLevel, string> = {
  passed: 'Порядок верный, максимум одна ошибка',
  partial: 'Каркас есть, но порядок или вложенность хромают',
  failed: 'Много ошибок, лишние блоки или подсмотренный эталон',
};

const BUILD_HOW_TO = ['Что нужно до цикла', 'Заголовок цикла или условия', 'Тело — с отступом вправо', 'Лишние блоки не брать'];

/**
 * Шкала собеседования сбоку от вопроса: какие уровни можно получить и за что.
 * Полученный уровень подсвечивается, но выставляет его ИИ, а не кандидат.
 */
export const GradeScale = ({ result, aiAvailable, build = false }: { result: QuestionResult | undefined; aiAvailable: boolean; build?: boolean }) => {
  const { c } = useTokens();
  const color = useMasteryColor();
  const current = result?.self ? SELF_TO_LEVEL[result.self] : null;
  const source = sourceOf(result);

  return (
    <Stack spacing={2}>
      <Box component="section" aria-label="Шкала оценки" sx={{ p: 2, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
        <Typography variant="overline" component="h2" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
          Что можно получить
        </Typography>
        <Stack spacing={0.75}>
          {MASTERY_LEVELS.map((level) => {
            const active = current === level;
            const { fg, bg } = color(level);
            return (
              <Box
                key={level}
                aria-current={active ? 'true' : undefined}
                sx={{
                  display: 'flex', gap: 1.25, alignItems: 'flex-start', p: 1.25, borderRadius: `${radius.md}px`,
                  border: `1px solid ${active ? fg : 'transparent'}`, bgcolor: active ? bg : 'transparent',
                  opacity: current && !active ? 0.5 : 1, transition: 'all .3s',
                }}
              >
                <MasteryIcon level={level} sx={{ fontSize: 18, mt: '1px', color: fg }} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
                    <Typography sx={{ fontSize: '.875rem', fontWeight: 650, color: active ? fg : c.text }}>{MASTERY_LABEL[level]}</Typography>
                    <Typography sx={{ fontSize: '.75rem', fontVariantNumeric: 'tabular-nums', color: c.textMuted, flexShrink: 0 }}>{SCALE[level].range}</Typography>
                  </Stack>
                  <Typography sx={{ fontSize: '.75rem', lineHeight: 1.4, color: c.textMuted }}>{build ? BUILD_SCALE[level] : SCALE[level].hint}</Typography>
                </Box>
              </Box>
            );
          })}
        </Stack>
        <Typography role="status" variant="caption" component="p" sx={{ mt: 1.25, color: source ? c.text : c.textMuted, fontWeight: source ? 600 : 400 }}>
          {source ??
            (build
              ? 'Балл посчитается по эталону сразу после сдачи сборки.'
              : aiAvailable
                ? 'Оценку поставит ИИ, когда сдадите ответ.'
                : 'ИИ недоступен — оцените ответ сами под полем ответа.')}
        </Typography>
      </Box>

      <Box component="section" aria-label="Как отвечать" sx={{ p: 2, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
        <Typography variant="overline" component="h2" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
          {build ? 'Как собирать' : 'Как отвечать'}
        </Typography>
        <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none', counterReset: 'step' }}>
          {(build ? BUILD_HOW_TO : HOW_TO).map((step) => (
            <Box
              component="li"
              key={step}
              sx={{
                display: 'flex', alignItems: 'center', gap: 1, py: 0.5, fontSize: '.8125rem', color: c.text,
                counterIncrement: 'step',
                '&::before': {
                  content: 'counter(step)', width: 20, height: 20, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center',
                  fontSize: '.6875rem', fontWeight: 700, color: c.accent, bgcolor: c.accentSoft,
                },
              }}
            >
              {step}
            </Box>
          ))}
        </Box>
        <Typography variant="caption" component="p" sx={{ mt: 1, color: c.textMuted }}>
          Эталон до сдачи ответа — сразу «Не прошёл».
        </Typography>
      </Box>
    </Stack>
  );
};
