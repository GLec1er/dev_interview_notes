import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  LinearProgress,
  Rating,
  Stack,
  Typography,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon,
  CheckCircle as CheckCircleIcon,
  QuizOutlined as QuizIcon,
  ScheduleOutlined as ScheduleIcon,
  VisibilityOffOutlined as VisibilityOffIcon,
  VisibilityOutlined as VisibilityIcon,
} from '@mui/icons-material';
import { useNavigate, useParams } from 'react-router-dom';
import { CategoryChip, DifficultyChip, EmptyState } from '../components/ui';
import { ContentRenderer } from '../components/ContentRenderer';
import { useCompanyQuestionsWithContent, useInterviewCard, usePrefetchQuestion } from '../queries/interview';
import { useProgress } from '../queries/progress';
import { radius, useTokens } from '../theme/tokens';
import type { Question } from '../types';

const RATING_HINTS: Record<number, string> = {
  1: 'Нужно больше практики — рекомендуем пересмотреть теорию',
  2: 'Есть пробелы — продолжайте практиковаться',
  3: 'Хороший уровень — нужна шлифовка',
  4: 'Отличная подготовка — осталось совсем чуть-чуть',
  5: 'Превосходно! Вы готовы к собеседованию',
};

const formatElapsed = (totalSeconds: number) => {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** Время с начала собеседования. Только для отображения, никуда не сохраняется. */
const ElapsedTimer = () => {
  const { c } = useTokens();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <Box
      role="timer"
      aria-label="Время собеседования"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.25,
        height: 32,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.md}px`,
        backgroundColor: c.surface,
        color: c.textMuted,
        fontSize: '0.8125rem',
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
      }}
    >
      <ScheduleIcon sx={{ fontSize: 16 }} />
      {formatElapsed(seconds)}
    </Box>
  );
};

interface QuestionViewProps {
  question: Question;
  /** Полный вопрос с ответами: приходит лениво, пока null — показываем загрузку. */
  full: Question | undefined;
  answersLoading: boolean;
  answersFailed: boolean;
}

/** Состояние «ответ открыт» живёт внутри и сбрасывается при смене вопроса через `key`. */
const QuestionView = ({ question, full, answersLoading, answersFailed }: QuestionViewProps) => {
  const { c } = useTokens();
  const [showAnswer, setShowAnswer] = useState(false);
  const [isAnswered, setIsAnswered] = useState(false);
  const answerBlocks = full?.answers?.[0]?.content;

  const handleToggleAnswer = () => {
    setShowAnswer((prev) => !prev);
    if (!showAnswer && !isAnswered) setIsAnswered(true);
  };

  return (
    <Box
      sx={{
        p: { xs: 2.5, sm: 4 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
      }}
    >
      <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.75, mb: 2 }}>
        <DifficultyChip difficulty={question.difficulty} />
        {question.category?.name && <CategoryChip name={question.category.name} />}
        {isAnswered && (
          <Chip
            size="small"
            icon={<CheckCircleIcon />}
            label="Ответ просмотрен"
            sx={{ color: c.success, backgroundColor: c.successSoft, borderColor: 'transparent', '& .MuiChip-icon': { color: c.success, fontSize: 14 } }}
          />
        )}
      </Stack>

      <Typography variant="h4" component="h1" sx={{ overflowWrap: 'anywhere', mb: 3 }}>
        {question.title}
      </Typography>

      <Box sx={{ color: c.text }}>
        {question.content && question.content.length > 0 ? (
          <ContentRenderer blocks={question.content} />
        ) : (
          <Typography variant="body2" color="text.secondary">
            Текст вопроса не загружен
          </Typography>
        )}
      </Box>

      <Divider sx={{ my: 3 }} />

      <Button
        variant="outlined"
        onClick={handleToggleAnswer}
        startIcon={showAnswer ? <VisibilityOffIcon /> : <VisibilityIcon />}
        aria-expanded={showAnswer}
        sx={{ width: { xs: '100%', sm: 'auto' } }}
      >
        {showAnswer ? 'Скрыть ответ' : 'Показать ответ'}
      </Button>

      {showAnswer && (
        <Box sx={{ mt: 3 }}>
          <Typography variant="overline" component="div" sx={{ color: c.textSubtle, mb: 1 }}>
            Рекомендуемый ответ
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
                Ответ пока не добавлен. Попробуйте найти рекомендуемый ответ самостоятельно.
              </Typography>
            )}
          </Box>
        </Box>
      )}
    </Box>
  );
};

export const InterviewModePage = () => {
  const navigate = useNavigate();
  const { companyId, questionIndex } = useParams<{ companyId: string; questionIndex: string }>();
  const { c } = useTokens();

  const [ratingDialogOpen, setRatingDialogOpen] = useState(false);
  const [userRating, setUserRating] = useState<number | null>(null);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const ratingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearRatingTimer = () => {
    if (ratingTimerRef.current) {
      clearTimeout(ratingTimerRef.current);
      ratingTimerRef.current = null;
    }
  };

  useEffect(() => clearRatingTimer, []);

  const questionsQuery = useCompanyQuestionsWithContent(companyId);
  const { completed } = useProgress();
  const prefetchQuestion = usePrefetchQuestion();
  const isLoading = questionsQuery.isPending;
  const questions = useMemo(() => questionsQuery.data ?? [], [questionsQuery.data]);
  const parsedIndex = parseInt(questionIndex ?? '', 10);
  // Нечисловой индекс (например `start`) означает «продолжить с первого непройденного».
  const resumeIndex = Math.max(0, questions.findIndex((q) => !completed.has(q.id)));
  const currentIndex = Number.isNaN(parsedIndex) ? resumeIndex : parsedIndex;
  const currentQuestion = questions[currentIndex];
  const isLast = currentIndex === questions.length - 1;
  const questionsUrl = `/companies/${companyId}/questions`;
  const card = useInterviewCard(currentQuestion?.id);
  const nextId = questions[currentIndex + 1]?.id;

  useEffect(() => {
    prefetchQuestion(nextId);
  }, [nextId, prefetchQuestion]);

  const handleNextQuestion = () => {
    if (currentIndex < questions.length - 1) {
      navigate(`/companies/${companyId}/interview/${currentIndex + 1}`);
    } else {
      setUserRating(null);
      setRatingSubmitted(false);
      setRatingDialogOpen(true);
    }
  };

  const handlePreviousQuestion = () => {
    if (currentIndex > 0) {
      navigate(`/companies/${companyId}/interview/${currentIndex - 1}`);
    }
  };

  const closeRatingDialog = () => {
    clearRatingTimer();
    setRatingDialogOpen(false);
  };

  const handleSubmitRating = () => {
    if (userRating === null) return;
    setRatingSubmitted(true);
    clearRatingTimer();
    ratingTimerRef.current = setTimeout(() => {
      ratingTimerRef.current = null;
      setRatingDialogOpen(false);
      if (currentIndex < questions.length - 1) {
        navigate(`/companies/${companyId}/interview/${currentIndex + 1}`);
      } else {
        navigate(questionsUrl);
      }
    }, 1000);
  };

  if (isLoading) {
    return (
      <Container maxWidth="md" sx={{ pb: { xs: 6, md: 10 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
          <CircularProgress size={28} />
        </Box>
      </Container>
    );
  }

  if (!currentQuestion) {
    return (
      <Container maxWidth="md" sx={{ pt: { xs: 3, md: 5 }, pb: { xs: 6, md: 10 } }}>
        <EmptyState
          icon={<QuizIcon />}
          title="Вопрос не найден"
          description={questions.length === 0 ? 'У этой компании пока нет вопросов для собеседования.' : undefined}
          action={
            <Button variant="outlined" onClick={() => navigate(questionsUrl)}>
              Вернуться к списку
            </Button>
          }
        />
      </Container>
    );
  }

  const progress = ((currentIndex + 1) / questions.length) * 100;

  return (
    <Container maxWidth="md" sx={{ pt: { xs: 2, md: 4 }, pb: { xs: 6, md: 10 } }}>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 2.5 }}>
        <Button
          variant="text"
          startIcon={<ArrowBackIcon />}
          onClick={() => navigate(questionsUrl)}
          sx={{ ml: -1.5, minWidth: 0, whiteSpace: 'normal', textAlign: 'left' }}
        >
          Выйти из собеседования
        </Button>
        <ElapsedTimer />
      </Stack>

      <Box sx={{ mb: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
          <Typography variant="body2" sx={{ color: c.textMuted }}>
            Вопрос
          </Typography>
          <Typography variant="body2" sx={{ color: c.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            {currentIndex + 1} / {questions.length}
          </Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={progress}
          aria-label={`Вопрос ${currentIndex + 1} из ${questions.length}`}
          sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
        />
      </Box>

      <QuestionView
        key={currentIndex}
        question={currentQuestion}
        full={card.data}
        answersLoading={card.isPending}
        answersFailed={card.isError}
      />

      <Stack direction="row" spacing={1.5} justifyContent="space-between" sx={{ mt: 3 }}>
        <Button
          variant="outlined"
          size="large"
          startIcon={<ArrowBackIcon />}
          onClick={handlePreviousQuestion}
          disabled={currentIndex === 0}
        >
          Назад
        </Button>
        <Button
          variant="contained"
          size="large"
          endIcon={isLast ? <CheckCircleIcon /> : <ArrowForwardIcon />}
          onClick={handleNextQuestion}
        >
          {isLast ? 'Завершить' : 'Далее'}
        </Button>
      </Stack>

      <Dialog open={ratingDialogOpen} onClose={closeRatingDialog} maxWidth="xs" fullWidth>
        <DialogTitle>{ratingSubmitted ? 'Спасибо за оценку!' : 'Оцените вашу подготовку'}</DialogTitle>
        <DialogContent>
          {!ratingSubmitted ? (
            <Stack spacing={2.5}>
              <Typography variant="body2" color="text.secondary">
                Как, по вашему мнению, вы ответили на все вопросы этой компании?
              </Typography>
              <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                <Rating
                  value={userRating}
                  onChange={(_, value) => setUserRating(value)}
                  size="large"
                  sx={{
                    '& .MuiRating-iconFilled': { color: c.warning },
                    '& .MuiRating-iconEmpty': { color: c.borderStrong },
                  }}
                />
              </Box>
              <Box
                sx={{
                  p: 1.5,
                  border: `1px solid ${c.border}`,
                  borderRadius: `${radius.md}px`,
                  backgroundColor: c.surface2,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  {userRating ? RATING_HINTS[userRating] : 'Выберите оценку вашей подготовки'}
                </Typography>
              </Box>
            </Stack>
          ) : (
            <Box sx={{ textAlign: 'center', py: 2 }}>
              <CheckCircleIcon sx={{ fontSize: 40, color: c.success, mb: 1.5 }} />
              <Typography variant="h6" sx={{ mb: 0.5 }}>
                Ваша оценка: {userRating} / 5
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Возвращаемся к списку вопросов…
              </Typography>
            </Box>
          )}
        </DialogContent>
        {!ratingSubmitted && (
          <DialogActions>
            <Button variant="outlined" onClick={closeRatingDialog}>
              Отмена
            </Button>
            <Button variant="contained" onClick={handleSubmitRating} disabled={userRating === null}>
              Оценить
            </Button>
          </DialogActions>
        )}
      </Dialog>
    </Container>
  );
};
