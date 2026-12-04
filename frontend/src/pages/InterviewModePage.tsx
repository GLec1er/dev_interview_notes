import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, Chip, CircularProgress, Container, Divider, LinearProgress, Stack, Typography } from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon,
  CheckCircle as CheckCircleIcon,
  QuizOutlined as QuizIcon,
  ScheduleOutlined as ScheduleIcon,
} from '@mui/icons-material';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { CategoryChip, DifficultyChip, EmptyState } from '../components/ui';
import { BitHost } from '../components/ui/BitHost';
import { bitSay, pickLine } from '../components/ui/bitVoice';
import {
  BUILD_SILENCE_LINES,
  buildQuestionLine,
  INTERVIEW_ROLE,
  markedLine,
  questionLine,
  resultsLine,
  SETUP_LINE,
  SILENCE_LINES,
  startLine,
} from '../components/interview/bitInterview';
import { ContentRenderer } from '../components/ContentRenderer';
import { AnswerPanel } from '../components/interview/AnswerPanel';
import { BuildPanel } from '../components/interview/constructor/BuildPanel';
import { findSequenceTask, withoutConstructor } from '../components/interview/constructor/sequence';
import { InterviewResults } from '../components/interview/InterviewResults';
import { InterviewSetup } from '../components/interview/InterviewSetup';
import { GradeScale } from '../components/interview/GradeScale';
import { ScoreBadge } from '../components/interview/ScoreBadge';
import { MASTERY_LABEL, useMasteryColor } from '../components/ui/masteryLevels';
import {
  buildPlan,
  DEFAULT_OPTIONS,
  isAnswered,
  scoreOf,
  SELF_TO_LEVEL,
  type InterviewOptions,
  type InterviewSession,
  loadSession,
  newSession,
  type QuestionResult,
  saveSession,
} from '../components/interview/session';
import { formatElapsed } from '../components/interview/time';
import { useAIReviewStatus, useCompanyQuestionsWithContent, useInterviewCard, usePrefetchQuestion } from '../queries/interview';
import { useProgress, useToggleCompleted } from '../queries/progress';
import { radius, useTokens } from '../theme/tokens';
import type { Question } from '../types';

/** Время с начала собеседования: считается от startedAt сессии, переживает перезагрузку. */
const ElapsedTimer = ({ startedAt }: { startedAt: number }) => {
  const { c } = useTokens();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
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
      {formatElapsed(Math.floor((now - startedAt) / 1000))}
    </Box>
  );
};

interface QuestionViewProps {
  question: Question;
  result: QuestionResult | undefined;
  onChange: (patch: Partial<QuestionResult>) => void;
}

/** Пауза без ответа, после которой Бит подсказывает, с чего начать. */
const SILENCE_MS = 45_000;

const QuestionView = ({ question, result, onChange }: QuestionViewProps) => {
  const { c } = useTokens();
  const card = useInterviewCard(question.id);
  const ai = useAIReviewStatus();
  const hasAnswer = isAnswered(result);
  const task = useMemo(() => findSequenceTask(question.content), [question.content]);
  const blocks = useMemo(() => withoutConstructor(question.content ?? []), [question.content]);

  // Молчание на вопросе: Бит один раз мягко подталкивает начать
  useEffect(() => {
    if (hasAnswer) return;
    const timer = window.setTimeout(
      () => (task ? bitSay(pickLine('silence:build', BUILD_SILENCE_LINES), 'focus', { move: 'nod' }) : bitSay(pickLine('silence', SILENCE_LINES), 'focus', { move: 'nod' })),
      SILENCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [hasAnswer, task]);

  return (
    <Box sx={{ p: { xs: 2.5, sm: 4 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.75, mb: 2 }}>
        <DifficultyChip difficulty={question.difficulty} />
        {question.category?.name && <CategoryChip name={question.category.name} />}
        {task && <Chip size="small" variant="outlined" label="Конструктор" />}
        {result?.review && <Chip size="small" label={`ИИ: ${result.review.score}/10`} />}
        {result?.build?.score !== undefined && <Chip size="small" label={`Сборка: ${result.build.score}/10`} />}
      </Stack>

      <Typography variant="h4" component="h1" sx={{ overflowWrap: 'anywhere', mb: 3 }}>
        {question.title}
      </Typography>

      <Box sx={{ color: c.text }}>
        {blocks.length > 0 ? (
          <ContentRenderer blocks={blocks} />
        ) : (
          <Typography variant="body2" color="text.secondary">
            Текст вопроса не загружен
          </Typography>
        )}
      </Box>

      <Divider sx={{ my: 3 }} />

      {task ? (
        <BuildPanel
          questionId={question.id}
          task={task}
          result={result}
          onChange={onChange}
          answerBlocks={card.data?.answers?.[0]?.content}
          answersLoading={card.isPending}
          answersFailed={card.isError}
        />
      ) : (
        <AnswerPanel
          questionId={question.id}
          result={result}
          onChange={onChange}
          ai={ai.data}
          aiPending={ai.isPending}
          answerBlocks={card.data?.answers?.[0]?.content}
          answersLoading={card.isPending}
          answersFailed={card.isError}
        />
      )}
    </Box>
  );
};

const Frame = ({ children, wide }: { children: ReactNode; wide?: boolean }) => (
  <Container maxWidth={wide ? 'lg' : 'md'} sx={{ pt: { xs: 2, md: 4 }, pb: { xs: 6, md: 10 } }}>
    {children}
  </Container>
);

interface InterviewFlowProps {
  /** Ключ сессии в localStorage: id компании или «roadmap:<slug>:<шаг>». */
  sessionKey: string | undefined;
  /** setup | results | номер вопроса плана. */
  questionIndex: string | undefined;
  questions: Question[];
  loading: boolean;
  /** Адрес собеседования: `${base}/setup`, `${base}/<n>`, `${base}/results`. */
  base: string;
  backUrl: string;
  backLabel: string;
  emptyText: string;
  setupTitle?: string;
  setupDefaults?: InterviewOptions;
}

/**
 * Собеседование с Битом по готовому списку вопросов (компания, шаг роадмапа).
 * `setup` — параметры, `<n>` — n-й вопрос плана, `results` — итоги.
 * План и ответы лежат в localStorage по ключу сессии: перезагрузка и выход не теряют прогресс.
 */
export const InterviewFlow = ({
  sessionKey,
  questionIndex,
  questions: source,
  loading,
  base,
  backUrl,
  backLabel,
  emptyText,
  setupTitle,
  setupDefaults,
}: InterviewFlowProps) => {
  const navigate = useNavigate();
  const { c } = useTokens();
  const masteryColor = useMasteryColor();

  const { completed } = useProgress();
  const toggleCompleted = useToggleCompleted();
  const ai = useAIReviewStatus();
  const prefetchQuestion = usePrefetchQuestion();
  const questions = source;
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const [session, setSession] = useState<InterviewSession | null>(() => loadSession(sessionKey));
  useEffect(() => saveSession(sessionKey, session), [sessionKey, session]);

  const questionsUrl = backUrl;
  // Старые ссылки /interview/<n> без сессии: весь список по порядку
  const plan = useMemo(
    () => (session?.ids ?? questions.map((q) => q.id)).filter((id) => byId.has(id)),
    [session, questions, byId],
  );
  const parsedIndex = parseInt(questionIndex ?? '', 10);
  const currentIndex = Number.isNaN(parsedIndex) ? -1 : parsedIndex;
  const currentQuestion = byId.get(plan[currentIndex]);
  const nextId = plan[currentIndex + 1];

  useEffect(() => {
    prefetchQuestion(nextId);
  }, [nextId, prefetchQuestion]);

  const updateResult = useCallback(
    (id: string, patch: Partial<QuestionResult>) =>
      setSession((prev) => {
        const s = prev ?? newSession(plan, { ...DEFAULT_OPTIONS, count: 0, order: 'sequential', onlyNew: false });
        const old = s.results[id] ?? { answer: '' };
        return { ...s, finishedAt: undefined, results: { ...s.results, [id]: { ...old, ...patch } } };
      }),
    [plan],
  );

  /** Сколько вопросов в только что начатом собеседовании: Бит объявит старт вместе с первым вопросом. */
  const startedRef = useRef(0);
  const start = (options: InterviewOptions) => {
    const ids = buildPlan(questions, options, completed);
    setSession(newSession(ids, options));
    startedRef.current = ids.length;
    navigate(`${base}/0`);
  };

  // Бит ведёт собеседование: объявляет каждый вопрос и подводит итоги
  const currentId = currentQuestion?.id;
  useEffect(() => {
    if (!currentQuestion) return;
    const revisit = isAnswered(session?.results[currentQuestion.id]);
    const line = findSequenceTask(currentQuestion.content)
      ? buildQuestionLine(currentIndex, plan.length, revisit)
      : questionLine(currentIndex, plan.length, currentQuestion, revisit);
    if (startedRef.current && currentIndex === 0) {
      bitSay(`${startLine(startedRef.current).text} ${line.text}`, 'cheer');
      startedRef.current = 0;
    } else bitSay(line.text, line.tone);
    // объявляем только при смене вопроса, не на каждую правку ответа
  }, [currentId, currentIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const showingResults = questionIndex === 'results' && Boolean(session);
  useEffect(() => {
    if (!showingResults || !session) return;
    const line = resultsLine(session);
    bitSay(line.text, line.tone);
  }, [showingResults]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => {
    setSession((prev) => (prev ? { ...prev, finishedAt: Date.now() } : newSession(plan, DEFAULT_OPTIONS)));
    navigate(`${base}/results`);
  };

  if (loading) {
    return (
      <Frame>
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
          <CircularProgress size={28} />
        </Box>
      </Frame>
    );
  }

  const backButton = (
    <Button variant="text" startIcon={<ArrowBackIcon />} onClick={() => navigate(questionsUrl)} sx={{ ml: -1.5, mb: 2, minWidth: 0 }}>
      {backLabel}
    </Button>
  );

  if (questionIndex === 'setup' || questionIndex === 'start') {
    return (
      <Frame>
        {backButton}
        <BitHost role={INTERVIEW_ROLE} fallback={SETUP_LINE} />
        {questions.length === 0 ? (
          <EmptyState icon={<QuizIcon />} title="Нет вопросов" description={emptyText} />
        ) : (
          <InterviewSetup
            questions={questions}
            completed={completed}
            ai={ai.data}
            current={session}
            title={setupTitle}
            defaults={setupDefaults}
            onStart={start}
            onResume={() => {
              const firstOpen = session ? session.ids.findIndex((id) => !isAnswered(session.results[id])) : -1;
              navigate(`${base}/${Math.max(0, firstOpen)}`);
            }}
          />
        )}
      </Frame>
    );
  }

  if (questionIndex === 'results') {
    if (!session) return <Navigate to={`${base}/setup`} replace />;
    return (
      <Frame>
        <BitHost role={INTERVIEW_ROLE} fallback="Подвожу итоги…" />
        <InterviewResults
          session={session}
          questions={byId}
          completed={completed}
          backTo={questionsUrl}
          backLabel={backLabel}
          onOpen={(i) => navigate(`${base}/${i}`)}
          onNew={() => navigate(`${base}/setup`)}
          onRetry={(ids) => {
            setSession(newSession(ids, { ...session.options, count: 0 }));
            navigate(`${base}/0`);
          }}
          onMarkCompleted={(ids) => {
            const line = markedLine(ids.length);
            bitSay(line.text, line.tone);
            ids.forEach((id) => toggleCompleted.mutate({ id, on: true }));
          }}
        />
      </Frame>
    );
  }

  if (!currentQuestion) {
    return (
      <Frame>
        <EmptyState
          icon={<QuizIcon />}
          title="Вопрос не найден"
          description={questions.length === 0 ? emptyText : undefined}
          action={
            <Button variant="outlined" onClick={() => navigate(`${base}/setup`)}>
              Настроить собеседование
            </Button>
          }
        />
      </Frame>
    );
  }

  const isLast = currentIndex === plan.length - 1;
  const progress = ((currentIndex + 1) / plan.length) * 100;
  const currentResult = session?.results[currentQuestion.id];

  const aiAvailable = Boolean(ai.data?.enabled) && ai.data!.used_today < ai.data!.daily_limit;

  return (
    <Frame wide>
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ mb: 2.5 }}>
        <Button
          variant="text"
          startIcon={<ArrowBackIcon />}
          onClick={() => navigate(questionsUrl)}
          sx={{ ml: -1.5, minWidth: 0, whiteSpace: 'normal', textAlign: 'left' }}
        >
          Выйти из собеседования
        </Button>
        {session && <ElapsedTimer startedAt={session.startedAt} />}
      </Stack>

      <Box sx={{ mb: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
          <Typography variant="body2" sx={{ color: c.textMuted }}>
            Вопрос
          </Typography>
          <Typography variant="body2" sx={{ color: c.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            {currentIndex + 1} / {plan.length}
          </Typography>
        </Stack>
        <LinearProgress
          variant="determinate"
          value={progress}
          aria-label={`Вопрос ${currentIndex + 1} из ${plan.length}`}
          sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
        />
        {session && plan.length <= 30 && (
          <Stack direction="row" spacing={0.5} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.5 }} aria-label="Навигация по вопросам">
            {plan.map((id, i) => {
              const r = session.results[id];
              const done = isAnswered(r);
              // точка окрашена уровнем, который поставил ИИ (или сам кандидат, когда ИИ недоступен)
              const fill = r?.self ? masteryColor(SELF_TO_LEVEL[r.self]).fg : done ? c.accent : 'transparent';
              return (
                <Box
                  key={id}
                  component="button"
                  type="button"
                  aria-label={`Вопрос ${i + 1}${r?.self ? `, ${MASTERY_LABEL[SELF_TO_LEVEL[r.self]].toLowerCase()}` : done ? ', есть ответ' : ''}`}
                  aria-current={i === currentIndex ? 'step' : undefined}
                  onClick={() => navigate(`${base}/${i}`)}
                  sx={{
                    all: 'unset',
                    cursor: 'pointer',
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    border: `1px solid ${i === currentIndex ? c.text : fill === 'transparent' ? c.borderStrong : fill}`,
                    boxShadow: i === currentIndex ? `0 0 0 2px ${c.bg}, 0 0 0 3px ${c.accent}` : 'none',
                    backgroundColor: fill,
                    '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 2 },
                  }}
                />
              );
            })}
          </Stack>
        )}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 280px' }, gap: 3, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          <BitHost role={INTERVIEW_ROLE} fallback={`Вопрос ${currentIndex + 1} из ${plan.length}. Я слушаю.`} />
          <QuestionView
            key={currentQuestion.id}
            question={currentQuestion}
            result={currentResult}
            onChange={(patch) => updateResult(currentQuestion.id, patch)}
          />
          <Stack direction="row" spacing={1.5} justifyContent="space-between" alignItems="center" sx={{ mt: 3 }}>
            <Button
              variant="outlined"
              size="large"
              startIcon={<ArrowBackIcon />}
              onClick={() => navigate(`${base}/${currentIndex - 1}`)}
              disabled={currentIndex === 0}
            >
              Назад
            </Button>
            {scoreOf(currentResult) !== undefined && <ScoreBadge score={scoreOf(currentResult)!} size="sm" />}
            <Button
              variant="contained"
              size="large"
              endIcon={isLast ? <CheckCircleIcon /> : <ArrowForwardIcon />}
              onClick={() => (isLast ? finish() : navigate(`${base}/${currentIndex + 1}`))}
            >
              {isLast ? 'Итоги' : 'Далее'}
            </Button>
          </Stack>
        </Box>
        <Box sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
          <GradeScale result={currentResult} aiAvailable={aiAvailable} build={Boolean(findSequenceTask(currentQuestion.content))} />
        </Box>
      </Box>
    </Frame>
  );
};

/** Собеседование по вопросам компании: `/companies/:companyId/interview/:questionIndex`. */
export const InterviewModePage = () => {
  const { companyId, questionIndex } = useParams<{ companyId: string; questionIndex: string }>();
  const questionsQuery = useCompanyQuestionsWithContent(companyId);
  const questions = useMemo(() => questionsQuery.data ?? [], [questionsQuery.data]);
  return (
    <InterviewFlow
      sessionKey={companyId}
      questionIndex={questionIndex}
      questions={questions}
      loading={questionsQuery.isPending}
      base={`/companies/${companyId}/interview`}
      backUrl={`/companies/${companyId}/questions`}
      backLabel="К вопросам компании"
      emptyText="У этой компании пока нет вопросов для собеседования."
    />
  );
};
