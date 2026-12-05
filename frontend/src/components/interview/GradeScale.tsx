import { Box, Stack, Typography } from '@mui/material';
import { MasteryIcon } from '../ui/Mastery';
import { MASTERY_LABEL, MASTERY_LEVELS, useMasteryColor } from '../ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import type { ConstructorKind, ConstructorMode, MasteryLevel } from '../../types';
import { followUpScores, SELF_TO_LEVEL, type QuestionResult, scoreOf, textScoreOf } from './session';
import { capLevel, HINT_SCORE_CAP, MAX_HINTS } from '../hints/ladder';

/** Что стоит за каждым уровнем: диапазон оценки ИИ и как его заработать. */
const SCALE: Record<MasteryLevel, { range: string; hint: string }> = {
  passed: { range: '8–10', hint: 'Полный ответ: суть, как устроено, пример' },
  partial: { range: '5–7', hint: 'Суть верна, но интервьюер копнул бы глубже' },
  failed: { range: '0–4', hint: 'Ошибки, пустой ответ или подсмотренный эталон' },
};

const HOW_TO = ['Суть в одной фразе', 'Как это устроено', 'Пример из практики', 'Подводные камни'];

/** Как называть первую часть: код на тестах, схема БД или сборка алгоритма. */
const buildNoun = (result: QuestionResult) => (result.code ? 'код' : result.build?.fields ? 'схема' : 'сборка');

/** Откуда уровень: для сборки с текстом — итог и обе части. */
const withTextSource = (result: QuestionResult) => {
  const final = scoreOf(result);
  const build = result.build?.score ?? result.code?.score;
  const text = textScoreOf(result);
  const noun = buildNoun(result);
  if (result.revealed && final === undefined) return 'Подсмотрен эталон';
  if (final !== undefined) return `Итог: ${final}/10 (${noun} ${build}, объяснение ${text})`;
  if (build !== undefined) return `${capitalize(noun)}: ${build}/10, объяснение ещё не оценено`;
  if (text !== undefined) return `Объяснение: ${text}/10, ${noun} не ${result.code ? 'сдан' : 'сдана'}`;
  return null;
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const sourceOf = (result: QuestionResult | undefined) =>
  result?.withText
    ? withTextSource(result)
    : result?.review
    ? followUpScores(result).length
      ? `Итог с уточнениями: ${scoreOf(result)}/10 (ответ ${result.review.score}, уточнения ${followUpScores(result).join(' и ')})`
      : `Оценка ИИ: ${result.review.score}/10`
    : result?.build?.score !== undefined
      ? `${capitalize(buildNoun(result))}: ${result.build.score}/10`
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

/** Схема БД: за баллом — поля по таблицам и внешние ключи. */
const SCHEMA_SCALE: Record<MasteryLevel, string> = {
  passed: 'Поля и ключи на местах, максимум одна ошибка',
  partial: 'Таблицы разобраны, но ключи или пара полей мимо',
  failed: 'Много ошибок, лишние поля или подсмотренный эталон',
};

const SCHEMA_HOW_TO = ['Каждый факт — в одной таблице', 'Ключ — на стороне «много»', 'Отметить, на что ссылается ключ', 'Лишние поля не брать'];

/** Сборка с текстом: уровень по среднему двух частей. */
const WITH_TEXT_SCALE: Record<MasteryLevel, string> = {
  passed: 'В среднем 8+: и сборка, и объяснение сильные',
  partial: 'В среднем 5–7: одна из частей хромает',
  failed: 'Обе части слабые или подсмотренный эталон',
};

const WITH_TEXT_HOW_TO = ['Собрать алгоритм из блоков', 'Сдать сборку', 'Объяснить словами, что спрошено', 'Итог — среднее двух баллов'];
const CODE_HOW_TO = ['Написать функцию, прогнать примеры', 'Сдать код на все тесты', 'Объяснить подход и сложность', 'Итог — среднее двух баллов'];
const SQL_HOW_TO = ['Написать запрос, прогнать пример', 'Сдать запрос на все наборы данных', 'Объяснить, почему запрос верный', 'Итог — среднее двух баллов'];

/** Код с тестами и объяснением: уровень по среднему двух частей. */
const CODE_SCALE: Record<MasteryLevel, string> = {
  passed: 'В среднем 8+: тесты проходят, объяснение сильное',
  partial: 'В среднем 5–7: часть тестов или объяснение хромают',
  failed: 'Тесты и объяснение слабые или подсмотренный эталон',
};
const SCHEMA_WITH_TEXT_HOW_TO = ['Разложить поля по таблицам', 'Сдать схему', 'Объяснить словами, что спрошено', 'Итог — среднее двух баллов'];

/**
 * Шкала собеседования сбоку от вопроса: какие уровни можно получить и за что.
 * Полученный уровень подсвечивается, но выставляет его ИИ, а не кандидат.
 */
export const GradeScale = ({
  result,
  aiAvailable,
  build = false,
  kind = 'sequence',
  hintsTotal = 0,
}: {
  result: QuestionResult | undefined;
  aiAvailable: boolean;
  /** Задание-конструктор: replace — только сборка, with_text — сборка и объяснение. */
  build?: false | ConstructorMode;
  /** Вид задания: алгоритм из шагов, схема БД, код или SQL-запрос на тестах (всегда with_text). */
  kind?: ConstructorKind | 'code' | 'sql';
  /** Сколько подсказок есть у вопроса: показываем цену каждой. */
  hintsTotal?: number;
}) => {
  const withText = build === 'with_text';
  const schema = kind === 'schema';
  const code = kind === 'code' || kind === 'sql';
  const howTo = kind === 'sql' ? SQL_HOW_TO : code ? CODE_HOW_TO : withText ? (schema ? SCHEMA_WITH_TEXT_HOW_TO : WITH_TEXT_HOW_TO) : build ? (schema ? SCHEMA_HOW_TO : BUILD_HOW_TO) : HOW_TO;
  const { c } = useTokens();
  const color = useMasteryColor();
  const current = result?.self ? SELF_TO_LEVEL[result.self] : null;
  const source = sourceOf(result);
  const hintsTaken = Math.min(result?.hints ?? 0, MAX_HINTS);
  // Уровни выше потолка за подсказки недоступны: приглушаем их
  const capped = (level: MasteryLevel) => !current && hintsTaken > 0 && capLevel(level, hintsTaken) !== level;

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
                  opacity: (current && !active) || capped(level) ? 0.5 : 1, transition: 'all .3s',
                }}
              >
                <MasteryIcon level={level} sx={{ fontSize: 18, mt: '1px', color: fg }} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={1}>
                    <Typography sx={{ fontSize: '.875rem', fontWeight: 650, color: active ? fg : c.text }}>{MASTERY_LABEL[level]}</Typography>
                    <Typography sx={{ fontSize: '.75rem', fontVariantNumeric: 'tabular-nums', color: c.textMuted, flexShrink: 0 }}>{SCALE[level].range}</Typography>
                  </Stack>
                  <Typography sx={{ fontSize: '.75rem', lineHeight: 1.4, color: c.textMuted }}>{code ? CODE_SCALE[level] : withText ? WITH_TEXT_SCALE[level] : build ? (schema ? SCHEMA_SCALE : BUILD_SCALE)[level] : SCALE[level].hint}</Typography>
                </Box>
              </Box>
            );
          })}
        </Stack>
        <Typography role="status" variant="caption" component="p" sx={{ mt: 1.25, color: source ? c.text : c.textMuted, fontWeight: source ? 600 : 400 }}>
          {source ??
            (code
              ? 'Код проверят тесты, объяснение — ИИ; итог — среднее.'
              : withText
              ? `${schema ? 'Схему' : 'Сборку'} оценит эталон, объяснение — ИИ; итог — среднее.`
              : build
              ? `Балл посчитается по эталону сразу после сдачи ${schema ? 'схемы' : 'сборки'}.`
              : aiAvailable
                ? 'Оценку поставит ИИ, когда сдадите ответ.'
                : 'ИИ недоступен — оцените ответ сами под полем ответа.')}
        </Typography>
        {hintsTaken > 0 && (
          <Typography variant="caption" component="p" sx={{ mt: 0.5, color: c.warning, fontWeight: 600 }}>
            {`Подсказки: ${hintsTaken} из ${Math.max(hintsTotal, hintsTaken)} · потолок ${HINT_SCORE_CAP[hintsTaken]}/10`}
          </Typography>
        )}
      </Box>

      <Box component="section" aria-label="Как отвечать" sx={{ p: 2, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface }}>
        <Typography variant="overline" component="h2" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.6, mb: 1 }}>
          {build === 'replace' ? (schema ? 'Как раскладывать' : 'Как собирать') : 'Как отвечать'}
        </Typography>
        <Box component="ol" sx={{ m: 0, p: 0, listStyle: 'none', counterReset: 'step' }}>
          {howTo.map((step) => (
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
          {hintsTotal > 0 && !build
            ? `Подсказка снижает потолок: до ${HINT_SCORE_CAP[1]}/10, затем до ${HINT_SCORE_CAP[2]}/10. Эталон до сдачи ответа — сразу «Не прошёл».`
            : 'Эталон до сдачи ответа — сразу «Не прошёл».'}
        </Typography>
      </Box>
    </Stack>
  );
};
