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
  FlagOutlined as FlagIcon,
  LightbulbOutlined as LightbulbIcon,
  MicNoneOutlined as MicIcon,
  StopCircleOutlined as StopIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
  VisibilityOutlined as VisibilityIcon,
} from '@mui/icons-material';
import { ContentRenderer } from '../ContentRenderer';
import { aiReviewErrorMessage, useAIReview } from '../../queries/interview';
import { useSetMastery } from '../../queries/progress';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { MasteryIcon } from '../ui/Mastery';
import { MASTERY_LABEL, levelFromScore, useMasteryColor } from '../ui/masteryLevels';
import { radius, useTokens } from '../../theme/tokens';
import type { AIReview, AIReviewStatus, ContentBlock } from '../../types';
import { ScoreBadge } from './ScoreBadge';
import { scoreLabel } from './score';
import { hasOpenFollowUp, LEVEL_TO_SELF, SELF_TO_LEVEL, type QuestionResult, type SelfMark } from './session';
import { appendDictation, useSpeechRecognition } from './useSpeechRecognition';
import { bitSay, holdBitMood } from '../ui/bitVoice';
import { DICTATION_LINE, REVIEW_FAILED, revealLine, reviewFollowUpLine, reviewLine, selfLine } from './bitInterview';
import { FollowUpThread } from './FollowUpThread';
import { HintCards } from '../hints/HintLadder';
import { capLevel, HINT_SCORE_CAP, MAX_HINTS, withHints } from '../hints/ladder';
import { hintLine } from '../hints/bitHints';

const ANSWER_MAX = 5000;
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

export const ReviewCard = ({ review, stale, threaded = false }: { review: AIReview; stale: boolean; threaded?: boolean }) => {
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
            {review.raw_score !== undefined && review.raw_score !== review.score
              ? `ИИ поставил ${review.raw_score}, ${withHints(review.hints ?? 0)} — ${review.score}`
              : review.hints
                ? `Оценка ИИ с учётом ${review.hints === 1 ? 'подсказки' : 'подсказок'}: потолок ${HINT_SCORE_CAP[Math.min(review.hints, MAX_HINTS)]}/10`
                : 'Оценка ИИ по шкале интервьюера, эталон учтён как ориентир'}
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
        {review.follow_up && !threaded && (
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

/** Эталонный ответ под полем ответа: открывается после оценки или ценой «Не прошёл». */
export const ReferenceAnswer = ({ blocks, loading, failed }: { blocks: ContentBlock[] | undefined; loading: boolean; failed: boolean }) => {
  const { c } = useTokens();
  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="overline" component="div" sx={{ color: c.textSubtle, mb: 1 }}>
        Эталонный ответ
      </Typography>
      <Box sx={{ color: c.text }}>
        {loading ? (
          <CircularProgress size={20} aria-label="Загрузка ответа" />
        ) : failed ? (
          <Typography variant="body2" color="error">
            Не удалось загрузить ответ. Закройте и откройте его ещё раз.
          </Typography>
        ) : blocks && blocks.length > 0 ? (
          <ContentRenderer blocks={blocks} />
        ) : (
          <Typography variant="body2" color="text.secondary">
            Ответ пока не добавлен.
          </Typography>
        )}
      </Box>
    </Box>
  );
};

/** Предупреждение: эталон открыт до сдачи, вопрос засчитан как «Не прошёл». */
export const RevealedAlert = () => (
  <Alert severity="error" variant="outlined" icon={<FlagIcon fontSize="inherit" />} sx={{ mt: 2 }}>
    Эталон открыт до ответа — вопрос засчитан как «Не прошёл». Прочитайте и вернитесь к нему после итогов.
  </Alert>
);

interface AnswerPanelProps {
  questionId: string;
  result: QuestionResult | undefined;
  onChange: (patch: Partial<QuestionResult>) => void;
  ai: AIReviewStatus | undefined;
  /** Статус ИИ ещё грузится: не показываем ручную оценку раньше времени. */
  aiPending: boolean;
  answerBlocks: ContentBlock[] | undefined;
  answersLoading: boolean;
  answersFailed: boolean;
  /** Подсказки вопроса: лестница перед эталоном. Пусто — только «Подсмотреть эталон». */
  hints?: string[];
  /**
   * Текстовая часть задания-конструктора: уровень и эталон ведёт родитель,
   * панель не трогает прогресс и не показывает свой эталон.
   */
  part?: boolean;
  /** Подпись и подсказка поля ответа. */
  label?: string;
  placeholder?: string;
  /** Что добавить к ответу для ИИ (код кандидата и результат тестов); в поле ответа не показывается. */
  reviewContext?: string;
  /** Уточняющие вопросы ИИ после проверки (выключаются в настройках собеседования). */
  followUps?: boolean;
  /** Строгий таймер: время вышло — поле закрывается, ответ сдаётся на проверку как есть. */
  timeUp?: boolean;
}

/**
 * Ответ кандидата, ИИ-проверка и эталон для одного вопроса.
 * Уровень ставит ИИ по оценке; сам кандидат оценивает себя, только когда ИИ недоступен или не ответил.
 * Эталон, открытый до оценки, засчитывает вопрос как «Не прошёл».
 */
export const AnswerPanel = ({
  questionId,
  result,
  onChange,
  ai,
  aiPending,
  answerBlocks,
  answersLoading,
  answersFailed,
  hints = [],
  part = false,
  label = 'Ваш ответ',
  placeholder = 'Ответьте так, как ответили бы интервьюеру: суть, как это устроено, пример, подводные камни',
  reviewContext,
  followUps = false,
  timeUp = false,
}: AnswerPanelProps) => {
  const { c } = useTokens();
  const masteryColor = useMasteryColor();
  const [showReference, setShowReference] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const review = useAIReview();
  const setMastery = useSetMastery();
  const answer = result?.answer ?? '';
  const remaining = ai ? Math.max(0, ai.daily_limit - ai.used_today) : 0;
  const revealed = Boolean(result?.revealed);
  const graded = Boolean(result?.review || result?.self);
  const aiUsable = Boolean(ai?.enabled) && remaining > 0;
  const hintsTaken = Math.min(result?.hints ?? 0, hints.length);
  const canHint = !part && !graded && !revealed && hintsTaken < hints.length;
  /** Число подсказок уходит в отметку и ИИ-проверку, только если их брали. */
  const hintsArg = hintsTaken ? { hints: hintsTaken } : {};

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

  // Бит слушает диктовку и «думает», пока ИИ проверяет ответ
  useEffect(() => {
    if (!speech.listening) return;
    bitSay(DICTATION_LINE.text, DICTATION_LINE.tone);
    return holdBitMood('listening');
  }, [speech.listening]);
  useEffect(() => (review.isPending ? holdBitMood('thinking') : undefined), [review.isPending]);

  const canCheck = aiUsable && !revealed && answer.trim().length > 0 && answer.length <= ANSWER_MAX && !review.isPending;

  /** Ручная оценка — запасной путь: ИИ выключен, лимит кончился или проверка упала. */
  const manualReason = revealed || result?.review || (aiPending && !ai)
    ? null
    : review.isError
      ? 'ИИ не смог проверить ответ'
      : !ai?.enabled
        ? 'ИИ-проверка сейчас недоступна'
        : remaining === 0
          ? 'Лимит ИИ-проверок на сегодня исчерпан'
          : null;

  const chooseSelf = (value: SelfMark | null) => {
    if (value) {
      const line = selfLine(value);
      bitSay(line.text, line.tone);
    }
    onChange({ self: value ?? undefined });
    if (!part) setMastery.mutate({ id: questionId, level: value ? SELF_TO_LEVEL[value] : null, ...hintsArg });
  };

  const runCheck = () => {
    if (speech.listening) speech.stop();
    const text = answer.trim();
    // контекст (код) обрезается, а не ответ: лимит запроса — ANSWER_MAX символов
    const payload = reviewContext ? `${text}\n\n${reviewContext}`.slice(0, ANSWER_MAX) : text;
    review.mutate(
      { questionId, answer: payload, ...hintsArg },
      {
        onSuccess: (data) => {
          // уточнения — только у самостоятельного вопроса: у части конструктора итог считает сборка
          const ask = followUps && !part && data.follow_up ? data.follow_up : '';
          const line = ask ? reviewFollowUpLine(data.score, ask) : reviewLine(data.score);
          bitSay(line.text, line.tone);
          const level = levelFromScore(data.score);
          onChange({ review: data, reviewedAnswer: text, self: LEVEL_TO_SELF[level], followUps: ask ? [{ question: ask }] : undefined });
          if (!part) setMastery.mutate({ id: questionId, level, ...hintsArg });
        },
        onError: () => bitSay(REVIEW_FAILED.text, REVIEW_FAILED.tone),
      },
    );
  };

  // Строгий таймер: время вышло — сдаём то, что написано, один раз
  const autoSubmitted = useRef(false);
  useEffect(() => {
    if (!timeUp || autoSubmitted.current) return;
    autoSubmitted.current = true;
    if (speech.listening) speech.stop();
    if (canCheck && !result?.review) runCheck();
  }, [timeUp]); // eslint-disable-line react-hooks/exhaustive-deps

  /** После оценки эталон — разбор ошибок; до неё — подсказка, и вопрос не засчитывается. */
  const reveal = () => {
    setConfirmReveal(false);
    if (speech.listening) speech.stop();
    setShowReference(true);
    onChange({ revealed: true, self: 'missed' });
    setMastery.mutate({ id: questionId, level: 'failed', ...hintsArg });
    const line = revealLine();
    bitSay(line.text, line.tone, { move: 'shake' });
  };
  const referenceFree = graded || revealed;
  // пока интервьюер ждёт ответа на уточнение, эталон закрыт: на собеседовании его не подсмотреть
  const followUpOpen = !part && hasOpenFollowUp(result);

  const takeHint = () => {
    const next = hintsTaken + 1;
    onChange({ hints: next });
    const line = hintLine(next);
    bitSay(line.text, line.tone);
  };

  return (
    <Box>
      <TextField
        label={label}
        placeholder={placeholder}
        multiline
        minRows={5}
        maxRows={18}
        fullWidth
        value={answer}
        onChange={(e) => onChange({ answer: e.target.value })}
        slotProps={{ input: { readOnly: timeUp }, formHelperText: { sx: { textAlign: 'right', mx: 0 } } }}
        error={answer.length > ANSWER_MAX}
        helperText={timeUp ? 'Время на вопрос вышло: ответ сдан как есть' : `${answer.length} / ${ANSWER_MAX}${answer.length > ANSWER_MAX ? ' — сократите ответ' : ''}`}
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
            {review.isPending ? 'ИИ проверяет…' : result?.review ? 'Проверить ещё раз' : 'Сдать ответ'}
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
              disabled={!speech.supported || review.isPending || revealed || timeUp}
              startIcon={speech.listening ? <StopIcon /> : <MicIcon />}
              aria-pressed={speech.listening}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              {speech.listening ? 'Остановить запись' : 'Надиктовать'}
            </Button>
          </span>
        </Tooltip>
        {canHint && (
          <Button
            variant="outlined"
            color="warning"
            onClick={takeHint}
            disabled={review.isPending}
            startIcon={<LightbulbIcon />}
            sx={{ borderStyle: 'dashed' }}
          >
            {`Подсказка ${hintsTaken + 1} из ${hints.length} · потолок ${HINT_SCORE_CAP[hintsTaken + 1]}/10`}
          </Button>
        )}
        {!part && (
          <Button
            variant={referenceFree ? 'outlined' : 'text'}
            color={referenceFree ? 'primary' : 'inherit'}
            onClick={() => (referenceFree ? setShowReference((v) => !v) : setConfirmReveal(true))}
            disabled={review.isPending || (followUpOpen && !showReference)}
            title={followUpOpen && !showReference ? 'Сначала ответьте на уточняющий вопрос' : undefined}
            startIcon={showReference ? <VisibilityOffIcon /> : referenceFree ? <VisibilityIcon /> : <FlagIcon />}
            aria-expanded={showReference}
            sx={referenceFree ? undefined : { color: c.textMuted }}
          >
            {showReference ? 'Скрыть эталон' : referenceFree ? 'Показать эталон' : 'Подсмотреть эталон'}
          </Button>
        )}
        {ai?.enabled && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: { sm: 'auto' } }}>
            {remaining > 0 ? `Проверок сегодня: ${remaining} из ${ai.daily_limit}` : 'Лимит ИИ-проверок на сегодня исчерпан'}
          </Typography>
        )}
      </Stack>

      {!part && hintsTaken > 0 && (
        <Box sx={{ mt: 2 }}>
          <HintCards hints={hints} taken={hintsTaken} />
        </Box>
      )}
      {revealed && !result?.review && !part && <RevealedAlert />}
      {review.isError && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {aiReviewErrorMessage(review.error)}
        </Alert>
      )}
      {result?.review && (
        <ReviewCard
          review={result.review}
          stale={result.reviewedAnswer !== undefined && result.reviewedAnswer !== answer.trim()}
          threaded={Boolean(result.followUps?.length)}
        />
      )}
      {result?.review && result.followUps?.length && !part ? (
        <FollowUpThread
          key={result.review.review_id}
          reviewId={result.review.review_id}
          mainScore={result.review.score}
          hints={result.review.hints ?? 0}
          reviewedAnswer={result.reviewedAnswer ?? answer.trim()}
          entries={result.followUps}
          aiEnabled={Boolean(ai?.enabled)}
          onChange={(entries, final) => {
            const level = levelFromScore(final);
            onChange({ followUps: entries, self: LEVEL_TO_SELF[level] });
            setMastery.mutate({ id: questionId, level, ...(result.review?.hints ? { hints: result.review.hints } : {}) });
          }}
        />
      ) : null}

      {showReference && !part && <ReferenceAnswer blocks={answerBlocks} loading={answersLoading} failed={answersFailed} />}

      {manualReason && (
        <Box sx={{ mt: 3, p: 2, border: `1px dashed ${c.borderStrong}`, borderRadius: `${radius.md}px` }}>
          <Typography variant="body2" sx={{ mb: 1.25 }}>
            {manualReason}. Оцените ответ сами — честно, как оценил бы интервьюер
            {hintsTaken >= MAX_HINTS ? ' (с планом ответа максимум «Частично»)' : ''}:
          </Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={result?.self ?? null}
            onChange={(_, value: SelfMark | null) => chooseSelf(value)}
            aria-label="Своя оценка ответа"
            sx={{ flexWrap: 'wrap' }}
          >
            {SELF_MARKS.map((mark) => {
              const level = SELF_TO_LEVEL[mark];
              return (
                <ToggleButton
                  key={mark}
                  value={mark}
                  disabled={capLevel(level, hintsTaken) !== level}
                  sx={{ px: 1.5, gap: 0.75, '&.Mui-selected, &.Mui-selected:hover': { color: masteryColor(level).fg, bgcolor: masteryColor(level).bg } }}
                >
                  <MasteryIcon level={level} sx={{ fontSize: 16 }} />
                  {MASTERY_LABEL[level]}
                </ToggleButton>
              );
            })}
          </ToggleButtonGroup>
        </Box>
      )}

      <ConfirmDialog
        open={confirmReveal}
        title="Подсмотреть эталон?"
        description={
          canHint
            ? 'Вопрос сразу засчитается как «Не прошёл», а проверка ИИ для него закроется. Сначала можно взять подсказку — она оставит шанс на зачёт.'
            : 'Вопрос сразу засчитается как «Не прошёл», а проверка ИИ для него закроется. На настоящем собеседовании подсказки не будет.'
        }
        confirmText="Подсмотреть"
        cancelText="Ещё подумаю"
        danger
        onConfirm={reveal}
        onClose={() => setConfirmReveal(false)}
      />
    </Box>
  );
};
