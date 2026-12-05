import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import {
  ForumOutlined as ForumIcon,
  HelpOutlineRounded as DontKnowIcon,
  MicNoneOutlined as MicIcon,
  SendRounded as SendIcon,
  StopCircleOutlined as StopIcon,
} from '@mui/icons-material';
import { aiReviewErrorMessage, isFollowUpDone, useFollowUpAnswer } from '../../queries/interview';
import { radius, useTokens } from '../../theme/tokens';
import { bitSay, holdBitMood } from '../ui/bitVoice';
import { followUpAskLine, followUpScoredLine } from './bitInterview';
import { ScoreBadge } from './ScoreBadge';
import { capScore } from '../hints/ladder';
import { finalScore, type FollowUpEntry } from './session';
import { appendDictation, useSpeechRecognition } from './useSpeechRecognition';

const ANSWER_MAX = 5000;

interface FollowUpThreadProps {
  reviewId: string;
  /** Основной балл ИИ за ответ на вопрос. */
  mainScore: number;
  /** Подсказки до ответа: итог с уточнениями не выше потолка за них. */
  hints?: number;
  /** Ответ, который проверял ИИ: сервер получает его как контекст, но не хранит. */
  reviewedAnswer: string;
  entries: FollowUpEntry[];
  /** ИИ сейчас доступен: без него на уточнение можно только ответить «Не знаю». */
  aiEnabled: boolean;
  onChange: (entries: FollowUpEntry[], final: number) => void;
}

/**
 * Уточняющие вопросы интервьюера после ИИ-проверки: до двух, как на живом собеседовании.
 * Итог вопроса — (2·основной + Σ уточнений) / (2 + n); «Не знаю» — 0 за уточнение.
 */
export const FollowUpThread = ({ reviewId, mainScore, hints = 0, reviewedAnswer, entries, aiEnabled, onChange }: FollowUpThreadProps) => {
  const { c } = useTokens();
  const mutation = useFollowUpAnswer();
  const [draft, setDraft] = useState('');
  const [closed, setClosed] = useState(false);
  const open = entries.find((e) => e.score === undefined);
  const answered = entries.filter((e) => e.score !== undefined);
  const scores = answered.map((e) => e.score!);

  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const onDictated = useCallback((text: string) => {
    const next = appendDictation(draftRef.current, text);
    draftRef.current = next;
    setDraft(next);
  }, []);
  const speech = useSpeechRecognition(onDictated);
  useEffect(() => (mutation.isPending ? holdBitMood('thinking') : undefined), [mutation.isPending]);
  useEffect(() => (speech.listening ? holdBitMood('listening') : undefined), [speech.listening]);

  const send = (answer: string | null) => {
    if (!open) return;
    if (speech.listening) speech.stop();
    const history = [reviewedAnswer, ...answered.map((e) => e.answer ?? '')];
    mutation.mutate(
      { reviewId, answer, history },
      {
        onSuccess: (reply) => {
          const done: FollowUpEntry = {
            question: open.question,
            answer: answer ?? undefined,
            skipped: answer === null,
            score: reply.score,
            comment: reply.comment,
          };
          const next = [...answered, done, ...(reply.next_follow_up ? [{ question: reply.next_follow_up }] : [])];
          setDraft('');
          onChange(next, reply.final_score);
          const line = reply.next_follow_up ? followUpAskLine(reply.next_follow_up, true) : followUpScoredLine(reply.final_score, answer === null);
          bitSay(line.text, line.tone);
        },
        onError: (err) => {
          if (isFollowUpDone(err)) {
            // сервер уже закрыл ветку (например, ответили в другой вкладке): дальше не спрашиваем
            setClosed(true);
            onChange(answered, capScore(finalScore(mainScore, scores), hints));
          }
        },
      },
    );
  };

  const text = draft.trim();
  const canSend = aiEnabled && text.length > 0 && draft.length <= ANSWER_MAX && !mutation.isPending;

  return (
    <Box
      role="region"
      aria-label="Уточняющие вопросы"
      sx={{ mt: 2.5, p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.accentBorder}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}
    >
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        <ForumIcon sx={{ fontSize: 18, color: c.accent }} />
        <Typography variant="overline" component="h3" sx={{ color: c.accent, lineHeight: 1.6 }}>
          Уточняющие вопросы интервьюера
        </Typography>
      </Stack>

      <Stack spacing={2}>
        {answered.map((e, i) => (
          <Box key={i}>
            <Typography variant="body2" sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>
              {i + 1}. {e.question}
            </Typography>
            <Stack direction="row" spacing={1.5} alignItems="flex-start" sx={{ mt: 1, pl: 2, borderLeft: `2px solid ${c.border}` }}>
              <ScoreBadge score={e.score!} size="sm" />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {e.skipped ? 'Не знаю' : e.answer}
                </Typography>
                {e.comment && (
                  <Typography variant="caption" component="p" sx={{ mt: 0.5, color: c.text, overflowWrap: 'anywhere' }}>
                    {e.comment}
                  </Typography>
                )}
              </Box>
            </Stack>
          </Box>
        ))}

        {open && !closed && (
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 650, mb: 1, overflowWrap: 'anywhere' }}>
              {answered.length + 1}. {open.question}
            </Typography>
            <TextField
              // новое поле на каждое уточнение: состояние фокуса прошлого не переносится
              key={answered.length}
              label="Ответ на уточнение"
              placeholder="Коротко, как ответили бы вслух"
              multiline
              minRows={2}
              maxRows={10}
              fullWidth
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              slotProps={{ input: { readOnly: mutation.isPending } }}
              error={draft.length > ANSWER_MAX}
              helperText={draft.length > ANSWER_MAX ? `${draft.length} / ${ANSWER_MAX} — сократите ответ` : undefined}
            />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mt: 1.25 }} alignItems={{ sm: 'center' }}>
              <Button
                variant="contained"
                onClick={() => send(text)}
                disabled={!canSend}
                startIcon={mutation.isPending ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
                sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
              >
                {mutation.isPending ? 'ИИ проверяет…' : 'Ответить'}
              </Button>
              {speech.supported && (
                <Button
                  variant="outlined"
                  color={speech.listening ? 'error' : 'primary'}
                  onClick={speech.listening ? speech.stop : speech.start}
                  disabled={mutation.isPending || !aiEnabled}
                  startIcon={speech.listening ? <StopIcon /> : <MicIcon />}
                  aria-pressed={speech.listening}
                >
                  {speech.listening ? 'Остановить' : 'Надиктовать'}
                </Button>
              )}
              <Button variant="text" color="inherit" onClick={() => send(null)} disabled={mutation.isPending} startIcon={<DontKnowIcon />} sx={{ color: c.textMuted }}>
                Не знаю
              </Button>
            </Stack>
            {!aiEnabled && (
              <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1 }}>
                ИИ сейчас недоступен: ответ на уточнение не проверить. Можно ответить «Не знаю» или перейти дальше — тогда уточнение не учтётся.
              </Typography>
            )}
            {mutation.isError && !isFollowUpDone(mutation.error) && (
              <Alert severity="warning" sx={{ mt: 1.5 }}>
                {aiReviewErrorMessage(mutation.error)}
              </Alert>
            )}
          </Box>
        )}
      </Stack>

      {answered.length > 0 && (
        <Typography variant="body2" sx={{ mt: 2, pt: 1.5, borderTop: `1px solid ${c.border}` }}>
          <b>Итог по вопросу: {capScore(finalScore(mainScore, scores), hints)}/10</b>
          <Box component="span" sx={{ color: c.textMuted }}>
            {' '}
            · ответ {mainScore}, {scores.length === 1 ? 'уточнение' : 'уточнения'} {scores.join(' и ')}; основной ответ весит вдвое больше
          </Box>
        </Typography>
      )}
    </Box>
  );
};
