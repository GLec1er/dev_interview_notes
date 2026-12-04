import { useCallback, useEffect, useRef, useState } from 'react';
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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  AutoAwesomeOutlined as AIIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  MicNoneOutlined as MicIcon,
  StopCircleOutlined as StopIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
  VisibilityOutlined as VisibilityIcon,
} from '@mui/icons-material';
import { ContentRenderer } from '../ContentRenderer';
import { aiReviewErrorMessage, useAIReview } from '../../queries/interview';
import { useProgress, useSetMastery } from '../../queries/progress';
import { MasteryIcon } from '../ui/Mastery';
import { MASTERY_LABEL, levelFromScore, useMasteryColor } from '../ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import type { AIReview, AIReviewStatus, ContentBlock, MasteryLevel } from '../../types';
import { ScoreBadge } from './ScoreBadge';
import { scoreLabel } from './score';
import type { QuestionResult, SelfMark } from './session';
import { appendDictation, useSpeechRecognition } from './useSpeechRecognition';

const ANSWER_MAX = 5000;

/** Самооценка в сессии хранится по-старому (knew/partial/missed), в прогрессе — как степень знания. */
const SELF_TO_LEVEL: Record<SelfMark, MasteryLevel> = { knew: 'passed', partial: 'partial', missed: 'failed' };
const LEVEL_TO_SELF: Record<MasteryLevel, SelfMark> = { passed: 'knew', partial: 'partial', failed: 'missed' };
const SELF_MARKS: SelfMark[] = ['knew', 'partial', 'missed'];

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
  const masteryColor = useMasteryColor();
  const [showReference, setShowReference] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const review = useAIReview();
  const progress = useProgress();
  const setMastery = useSetMastery();
  const answer = result?.answer ?? '';
  const savedLevel = progress.levelOf(questionId);
  const remaining = ai ? Math.max(0, ai.daily_limit - ai.used_today) : 0;

  // Надиктованное дописывается к актуальному тексту, а не к тому, что был на момент нажатия
  const answerRef = useRef(answer);
  useEffect(() => {
    answerRef.current = answer;
  }, [answer]);
  const onDictated = useCallback(
    (text: string) => {
      const next = appendDictation(answerRef.current, text);
      answerRef.current = next;
      onChange({ answer: next });
    },
    [onChange],
  );
  const speech = useSpeechRecognition(onDictated);

  const canCheck = Boolean(ai?.enabled) && remaining > 0 && answer.trim().length > 0 && answer.length <= ANSWER_MAX && !review.isPending;

  const chooseSelf = (value: SelfMark | null, fromAI = false) => {
    onChange({ self: value ?? undefined });
    setSuggested(fromAI);
    setMastery.mutate({ id: questionId, level: value ? SELF_TO_LEVEL[value] : null });
  };

  const runCheck = () => {
    if (speech.listening) speech.stop();
    const text = answer.trim();
    review.mutate(
      { questionId, answer: text },
      {
        onSuccess: (data) => {
          onChange({ review: data, reviewedAnswer: text });
          // Уровень по оценке ИИ ставится, только пока пользователь не выбрал его сам
          if (!result?.self || suggested) chooseSelf(LEVEL_TO_SELF[levelFromScore(data.score)], true);
        },
      },
    );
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
      {speech.listening && (
        <Stack direction="row" spacing={1} alignItems="center" role="status" sx={{ mt: 0.5, color: c.textMuted }}>
          <Box
            sx={{
              width: 8, height: 8, borderRadius: '50%', bgcolor: c.danger, flexShrink: 0,
              animation: 'mic-pulse 1.2s ease-in-out infinite',
              '@keyframes mic-pulse': { '50%': { opacity: 0.3 } },
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          <Typography variant="caption" sx={{ overflowWrap: 'anywhere' }}>
            {speech.interim ? speech.interim : 'Слушаю… Говорите, текст появится в поле ответа.'}
          </Typography>
        </Stack>
      )}
      {speech.error && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {speech.error}
        </Alert>
      )}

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
        <Tooltip
          title={
            speech.supported
              ? 'Речь распознаёт браузер (Chrome — через сервис Google). Текст можно поправить перед проверкой.'
              : 'Голосовой ввод не поддерживается этим браузером. Он работает в Chrome, Edge и Safari.'
          }
        >
          <span>
            <Button
              variant="outlined"
              color={speech.listening ? 'error' : 'primary'}
              onClick={speech.listening ? speech.stop : speech.start}
              disabled={!speech.supported || review.isPending}
              startIcon={speech.listening ? <StopIcon /> : <MicIcon />}
              aria-pressed={speech.listening}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              {speech.listening ? 'Остановить запись' : 'Надиктовать'}
            </Button>
          </span>
        </Tooltip>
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
          Уровень знания:
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={result?.self ?? null}
          onChange={(_, value: SelfMark | null) => chooseSelf(value)}
          aria-label="Уровень знания вопроса"
        >
          {SELF_MARKS.map((mark) => {
            const level = SELF_TO_LEVEL[mark];
            return (
              <ToggleButton
                key={mark}
                value={mark}
                sx={{ px: 1.5, gap: 0.75, '&.Mui-selected, &.Mui-selected:hover': { color: masteryColor(level).fg, bgcolor: masteryColor(level).bg } }}
              >
                <MasteryIcon level={level} sx={{ fontSize: 16 }} />
                {MASTERY_LABEL[level]}
              </ToggleButton>
            );
          })}
        </ToggleButtonGroup>
      </Stack>
      <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 1 }}>
        {result?.self && suggested
          ? 'Уровень предложен по оценке ИИ и сохранён в прогрессе. Можно изменить.'
          : result?.self
            ? 'Сохранено в прогрессе.'
            : savedLevel
              ? `Сейчас в прогрессе: ${MASTERY_LABEL[savedLevel].toLowerCase()}.`
              : '«Прошёл» — ответили полностью, «Частично» — суть верна, но есть пробелы.'}
      </Typography>
    </Box>
  );
};
