import { useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import {
  CheckCircleOutline as CheckIcon,
  Replay as ReplayIcon,
  StickyNote2Outlined as NoteIcon,
  Tune as TuneIcon,
} from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { StatCard } from '../ui';
import { useNotes } from '../../queries/study';
import { plural } from '../../utils/difficulty';
import { radius, useTokens } from '../../theme/tokens';
import type { Question } from '../../types';
import { ScoreBadge } from './ScoreBadge';
import { useScoreColors } from './score';
import { followUpScores, hasOpenFollowUp, type InterviewSession, type Outcome, scoreOf, STRONG_SCORE, summarize } from './session';
import { formatElapsed } from './time';
import { hintsText } from '../hints/ladder';

const SELF_LABEL = { knew: 'прошёл', partial: 'частично', missed: 'не прошёл' } as const;

const verdict = (average: number | null, weak: number, total: number) => {
  if (average !== null) {
    if (average >= STRONG_SCORE) return 'Уровень ответов как у сильного кандидата. Повторите слабые места и можно идти на собеседование.';
    if (average >= 6) return 'Хорошая база, но есть пробелы: разберите вопросы с оценкой ниже 7.';
    return 'Пока рано: перечитайте эталоны слабых вопросов и пройдите их ещё раз.';
  }
  if (total === 0) return '';
  return weak === 0 ? 'По самооценке все вопросы освоены.' : 'Пройдите ещё раз вопросы, которые вызвали трудности.';
};

interface InterviewResultsProps {
  session: InterviewSession;
  questions: Map<string, Question>;
  completed: Set<string>;
  onRetry: (ids: string[]) => void;
  onNew: () => void;
  onOpen: (index: number) => void;
  onMarkCompleted: (ids: string[]) => void;
  backTo: string;
  /** Подпись ссылки «назад»: к вопросам компании, к роадмапу. */
  backLabel?: string;
}

export const InterviewResults = ({ session, questions, completed, onRetry, onNew, onOpen, onMarkCompleted, backTo, backLabel = 'К вопросам компании' }: InterviewResultsProps) => {
  const { c } = useTokens();
  const colors = useScoreColors();
  const notes = useNotes().byId;
  const [marked, setMarked] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const s = summarize(session);
  const toMark = s.strongIds.filter((id) => !completed.has(id));
  const elapsed = Math.round(((session.finishedAt ?? openedAt) - session.startedAt) / 1000);
  const outcomeLabel: Record<Outcome, { text: string; color: string }> = {
    strong: { text: 'Освоен', color: c.success },
    ok: { text: 'Приемлемо', color: c.warning },
    weak: { text: 'Повторить', color: c.danger },
    skipped: { text: 'Без ответа', color: c.textSubtle },
  };

  return (
    <Box>
      <Typography variant="h4" component="h1" sx={{ mb: 1 }}>
        Итоги собеседования
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3, maxWidth: '65ch' }}>
        {verdict(s.average, s.weakIds.length, session.ids.length)}
      </Typography>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', md: 'repeat(4, minmax(0,1fr))' }, gap: 1.5, mb: 3 }}>
        <StatCard
          label="Средняя оценка ИИ"
          value={s.average === null ? '—' : `${s.average.toFixed(1)}/10`}
          color={s.average === null ? undefined : colors(Math.round(s.average)).fg}
          hint={s.reviewed ? `${s.reviewed} ${plural(s.reviewed, ['проверка', 'проверки', 'проверок'])}` : 'проверок не было'}
        />
        <StatCard label="Отвечено" value={`${s.answered}/${session.ids.length}`} />
        <StatCard label="Освоено" value={s.strongIds.length} color={c.success} />
        <StatCard label="Время" value={formatElapsed(elapsed)} />
      </Box>

      <Box sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, overflow: 'hidden', backgroundColor: c.surface, mb: 3 }}>
        {s.results.map(({ id, result, outcome }, index) => {
          const q = questions.get(id);
          const label = outcomeLabel[outcome];
          return (
            <Stack
              key={id}
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ px: 2, py: 1.25, borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 } }}
            >
              <Typography variant="caption" sx={{ color: c.textSubtle, width: 22, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                {index + 1}
              </Typography>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  component="button"
                  type="button"
                  onClick={() => onOpen(index)}
                  sx={{ all: 'unset', cursor: 'pointer', fontSize: '.875rem', fontWeight: 600, overflowWrap: 'anywhere', '&:hover': { color: c.accent }, '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 } }}
                >
                  {q?.title ?? 'Вопрос удалён'}
                </Typography>
                <Typography variant="caption" component="div" sx={{ color: label.color }}>
                  {label.text}
                  {followUpScores(result).length > 0 && ` · с уточнениями (${followUpScores(result).join(', ')})`}
                  {hasOpenFollowUp(result) && ' · уточнение без ответа'}
                  {result?.revealed && scoreOf(result) === undefined
                    ? ' · подсмотрен эталон'
                    : result?.withText && scoreOf(result) !== undefined
                      ? ` · ${result.code ? 'код' : result.build?.fields ? 'схема' : 'сборка'} + объяснение`
                      : result?.build?.score !== undefined && !result.review
                      ? ' · конструктор'
                      : result?.self && scoreOf(result) === undefined
                        ? ` · своя оценка: ${SELF_LABEL[result.self]}`
                        : ''}
                  {result?.hints ? ` · ${hintsText(result.hints)}` : ''}
                </Typography>
                {notes.get(id) && (
                  <Typography variant="caption" component="div" sx={{ mt: 0.25, display: 'flex', gap: 0.5, alignItems: 'flex-start', color: c.textMuted, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    <NoteIcon aria-label="Моя заметка" sx={{ fontSize: 13, mt: '2px', flexShrink: 0 }} />
                    {notes.get(id)}
                  </Typography>
                )}
              </Box>
              {scoreOf(result) !== undefined && <ScoreBadge score={scoreOf(result)!} size="sm" />}
            </Stack>
          );
        })}
      </Box>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} flexWrap="wrap" useFlexGap>
        {s.weakIds.length > 0 && (
          <Button
            variant="contained"
            startIcon={<ReplayIcon />}
            onClick={() => onRetry(s.weakIds)}
            sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
          >
            Повторить слабые ({s.weakIds.length})
          </Button>
        )}
        {toMark.length > 0 && !marked && (
          <Button
            variant="outlined"
            startIcon={<CheckIcon />}
            onClick={() => {
              onMarkCompleted(toMark);
              setMarked(true);
            }}
          >
            Отметить освоенные как «Прошёл» ({toMark.length})
          </Button>
        )}
        <Button variant="outlined" startIcon={<TuneIcon />} onClick={onNew}>
          Новое собеседование
        </Button>
        <Button component={RouterLink} to={backTo} variant="text">
          {backLabel}
        </Button>
      </Stack>
    </Box>
  );
};
