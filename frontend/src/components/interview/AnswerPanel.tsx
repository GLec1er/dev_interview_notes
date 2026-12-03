import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Collapse,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  AutoAwesomeOutlined as AIIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
  VisibilityOutlined as VisibilityIcon,
} from '@mui/icons-material';
import { ContentRenderer } from '../ContentRenderer';
import { aiReviewErrorMessage, useAIReview } from '../../queries/interview';
import { radius, useTokens } from '../../theme/tokens';
import type { AIReview, AIReviewStatus, ContentBlock } from '../../types';
import { ScoreBadge } from './ScoreBadge';
import { scoreLabel } from './score';
import type { QuestionResult, SelfMark } from './session';

const ANSWER_MAX = 5000;

const SELF_MARKS: { value: SelfMark; label: string }[] = [
  { value: 'knew', label: 'Знал' },
  { value: 'partial', label: 'Частично' },
  { value: 'missed', label: 'Не знал' },
];

const ReviewList = ({ title, items, color }: { title: string; items: string[]; color: string }) =>
  items.length ? (
    <Box>
      <Typography variant="overline" component="h3" sx={{ color, display: 'block', lineHeight: 1.6 }}>
        {title}
      </Typography>
      <Box component="ul" sx={{ m: 0, pl: 2.5, '& li': { mb: 0.5 } }}>
        {items.map((item, i) => (
          <Typography component="li" variant="body2" key={i} sx={{ overflowWrap: 'anywhere' }}>
            {item}
          </Typography>
        ))}
      </Box>
    </Box>
  ) : null;

export const ReviewCard = ({ review, stale }: { review: AIReview; stale: boolean }) => {
  const { c } = useTokens();
  const [showImproved, setShowImproved] = useState(false);
  return (
    <Box
      aria-label="Оценка ИИ"
      role="region"
      sx={{ mt: 2.5, p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface2 }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 1.5 }}>
        <ScoreBadge score={review.score} />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 650 }}>{scoreLabel(review.score)}</Typography>
          <Typography variant="caption" color="text.secondary">
            Оценка ИИ по шкале интервьюера, эталон учтён как ориентир
          </Typography>
        </Box>
      </Stack>
      {stale && (
        <Alert severity="info" sx={{ mb: 1.5 }}>
          Ответ изменён после проверки: оценка относится к прошлой версии.
        </Alert>
      )}
      <Typography variant="body2" sx={{ mb: 2, overflowWrap: 'anywhere' }}>
        {review.summary}
      </Typography>
      <Stack spacing={1.5}>
        <ReviewList title="Сильные стороны" items={review.strengths} color={c.success} />
        <ReviewList title="Чего не хватает" items={review.gaps} color={c.warning} />
        <ReviewList title="Ошибки" items={review.mistakes} color={c.danger} />
        {review.follow_up && (
          <Box sx={{ p: 1.5, borderLeft: `3px solid ${c.accent}`, backgroundColor: c.accentSoft, borderRadius: '4px' }}>
            <Typography variant="overline" component="h3" sx={{ color: c.accent, display: 'block', lineHeight: 1.6 }}>
              Уточняющий вопрос интервьюера
            </Typography>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {review.follow_up}
            </Typography>
          </Box>
        )}
        {review.improved_answer && (
          <Box>
            <Button
              size="small"
              onClick={() => setShowImproved((v) => !v)}
              endIcon={showImproved ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              aria-expanded={showImproved}
              sx={{ ml: -1 }}
            >
              Как ответить сильнее
            </Button>
            <Collapse in={showImproved}>
              <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {review.improved_answer}
              </Typography>
            </Collapse>
          </Box>
        )}
      </Stack>
    </Box>
  );
};

interface AnswerPanelProps {
  questionId: string;
  result: QuestionResult | undefined;
  onChange: (patch: Partial<QuestionResult>) => void;
  ai: AIReviewStatus | undefined;
  answerBlocks: ContentBlock[] | undefined;
  answersLoading: boolean;
  answersFailed: boolean;
}

/** Ответ кандидата, ИИ-проверка, эталон и самооценка для одного вопроса. */
export const AnswerPanel = ({ questionId, result, onChange, ai, answerBlocks, answersLoading, answersFailed }: AnswerPanelProps) => {
  const { c } = useTokens();
  const [showReference, setShowReference] = useState(false);
  const review = useAIReview();
  const answer = result?.answer ?? '';
  const remaining = ai ? Math.max(0, ai.daily_limit - ai.used_today) : 0;
  const canCheck = Boolean(ai?.enabled) && remaining > 0 && answer.trim().length > 0 && answer.length <= ANSWER_MAX && !review.isPending;

  const runCheck = () => {
    const text = answer.trim();
    review.mutate({ questionId, answer: text }, { onSuccess: (data) => onChange({ review: data, reviewedAnswer: text }) });
  };

  return (
    <Box>
      <TextField
        label="Ваш ответ"
        placeholder="Ответьте так, как ответили бы интервьюеру: суть, как это устроено, пример, подводные камни"
        multiline
        minRows={5}
        maxRows={18}
        fullWidth
        value={answer}
        onChange={(e) => onChange({ answer: e.target.value })}
        error={answer.length > ANSWER_MAX}
        helperText={`${answer.length} / ${ANSWER_MAX}${answer.length > ANSWER_MAX ? ' — сократите ответ' : ''}`}
        slotProps={{ formHelperText: { sx: { textAlign: 'right', mx: 0 } } }}
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 1.5 }} alignItems={{ sm: 'center' }}>
        {ai?.enabled && (
          <Button
            variant="contained"
            onClick={runCheck}
            disabled={!canCheck}
            startIcon={review.isPending ? <CircularProgress size={16} color="inherit" /> : <AIIcon />}
            sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}
          >
            {review.isPending ? 'ИИ проверяет…' : result?.review ? 'Проверить ещё раз' : 'Проверить с ИИ'}
          </Button>
        )}
        <Button
          variant="outlined"
          onClick={() => setShowReference((v) => !v)}
          startIcon={showReference ? <VisibilityOffIcon /> : <VisibilityIcon />}
          aria-expanded={showReference}
        >
          {showReference ? 'Скрыть эталон' : 'Показать эталон'}
        </Button>
        {ai?.enabled && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
            {remaining > 0 ? `ИИ-проверок сегодня: осталось ${remaining} из ${ai.daily_limit}` : 'Лимит ИИ-проверок на сегодня исчерпан'}
          </Typography>
        )}
      </Stack>

      {review.isError && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {aiReviewErrorMessage(review.error)}
        </Alert>
      )}
      {result?.review && <ReviewCard review={result.review} stale={result.reviewedAnswer !== undefined && result.reviewedAnswer !== answer.trim()} />}

      {showReference && (
        <Box sx={{ mt: 3 }}>
          <Typography variant="overline" component="div" sx={{ color: c.textSubtle, mb: 1 }}>
            Эталонный ответ
          </Typography>
          <Box sx={{ color: c.text }}>
            {answersLoading ? (
              <CircularProgress size={20} aria-label="Загрузка ответа" />
            ) : answersFailed ? (
              <Typography variant="body2" color="error">
                Не удалось загрузить ответ. Закройте и откройте его ещё раз.
              </Typography>
            ) : answerBlocks && answerBlocks.length > 0 ? (
              <ContentRenderer blocks={answerBlocks} />
            ) : (
              <Typography variant="body2" color="text.secondary">
                Ответ пока не добавлен.
              </Typography>
            )}
          </Box>
        </Box>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ mt: 3 }}>
        <Typography variant="body2" color="text.secondary">
          Самооценка:
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={result?.self ?? null}
          onChange={(_, value: SelfMark | null) => onChange({ self: value ?? undefined })}
          aria-label="Самооценка ответа"
        >
          {SELF_MARKS.map((m) => (
            <ToggleButton key={m.value} value={m.value} sx={{ px: 1.75 }}>
              {m.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
    </Box>
  );
};
