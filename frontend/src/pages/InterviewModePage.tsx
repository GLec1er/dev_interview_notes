import { type MutableRefObject, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Container, Divider, Stack, Typography } from '@mui/material';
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
  SCHEMA_SILENCE_LINES,
  buildQuestionLine,
  CODE_SILENCE_LINES,
  SQL_SILENCE_LINES,
  codeQuestionLine,
  INTERVIEW_ROLE,
  markedLine,
  mockStartLine,
  QUESTION_OVER_LINE,
  QUESTION_STRICT_LINE,
  QUESTION_WARN_LINE,
  questionLine,
  resultsLine,
  SETUP_LINE,
  SILENCE_LINES,
  startLine,
  TOTAL_OVER_LINE,
  TOTAL_WARN_LINE,
} from '../components/interview/bitInterview';
import { InterviewTimer } from '../components/interview/InterviewTimer';
import { ContentRenderer } from '../components/ContentRenderer';
import { AnswerPanel } from '../components/interview/AnswerPanel';
import { BuildPanel } from '../components/interview/constructor/BuildPanel';
import { CodeTaskPanel } from '../components/interview/CodeTaskPanel';
import { findPracticeTask, taskLang } from '../components/practice/task';
import { withoutConstructor } from '../components/interview/constructor/sequence';
import { findConstructorTask } from '../components/interview/constructor/task';
import { InterviewResults } from '../components/interview/InterviewResults';
import { InterviewSetup } from '../components/interview/InterviewSetup';
import { GradeScale } from '../components/interview/GradeScale';
import { QuestionSteps } from '../components/interview/QuestionSteps';
import { ScoreBadge } from '../components/interview/ScoreBadge';
import {
  aiScoreOf,
  buildPlan,
  DEFAULT_OPTIONS,
  isAnswered,
  scoreOf,
  type InterviewOptions,
  type InterviewSession,
  loadSession,
  newSession,
  type QuestionResult,
  saveSession,
} from '../components/interview/session';
import { formatElapsed, type TimerEvent } from '../components/interview/time';
import { useAIReviewStatus, useCompanyQuestionsWithContent, useInterviewCard, usePrefetchQuestion } from '../queries/interview';
import { useProgress, useToggleCompleted } from '../queries/progress';
import { radius, useTokens } from '../theme/tokens';
import type { MockInterview, Question } from '../types';

/** Сколько можно добавить к общему времени (как на сервере): 3 × 10 минут. */
const MAX_EXTRA_SECONDS = 1800;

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
  /** Уточняющие вопросы ИИ включены в настройках собеседования. */
  followUps: boolean;
  /** Строгий таймер: время на вопрос вышло, ответ сдаётся как есть. */
  timeUp?: boolean;
}

/** Пауза без ответа, после которой Бит подсказывает, с чего начать. */
const SILENCE_MS = 45_000;

const QuestionView = ({ question, result, onChange, followUps, timeUp = false }: QuestionViewProps) => {
  const { c } = useTokens();
  const card = useInterviewCard(question.id);
  const ai = useAIReviewStatus();
  const hasAnswer = isAnswered(result);
  const task = useMemo(() => findConstructorTask(question.content), [question.content]);
  const practice = useMemo(() => (task ? null : findPracticeTask(question.content)), [task, question.content]);
  const blocks = useMemo(() => withoutConstructor(question.content ?? []), [question.content]);

  // Молчание на вопросе: Бит один раз мягко подталкивает начать
  useEffect(() => {
    if (hasAnswer) return;
    const timer = window.setTimeout(
      () =>
        task
          ? bitSay(task.kind === 'schema' ? pickLine('silence:schema', SCHEMA_SILENCE_LINES) : pickLine('silence:build', BUILD_SILENCE_LINES), 'focus', { move: 'nod' })
          : bitSay(practice ? (taskLang(practice) === 'sql' ? pickLine('silence:sql', SQL_SILENCE_LINES) : pickLine('silence:code', CODE_SILENCE_LINES)) : pickLine('silence', SILENCE_LINES), 'focus', { move: 'nod' }),
      SILENCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [hasAnswer, task, practice]);

  return (
    <Box sx={{ p: { xs: 2.5, sm: 4 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.75, mb: 2 }}>
        <DifficultyChip difficulty={question.difficulty} />
        {question.category?.name && <CategoryChip name={question.category.name} />}
        {task && <Chip size="small" variant="outlined" label="Конструктор" />}
        {practice && <Chip size="small" variant="outlined" label="Код" />}
        {result?.review && !result.withText && <Chip size="small" label={`ИИ: ${aiScoreOf(result)}/10`} />}
        {result?.build?.score !== undefined && <Chip size="small" label={`${task?.kind === 'schema' ? 'Схема' : 'Сборка'}: ${result.build.score}/10`} />}
        {result?.code?.score !== undefined && <Chip size="small" label={`Тесты: ${result.code.score}/10`} />}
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
          ai={ai.data}
          aiPending={ai.isPending}
        />
      ) : practice ? (
        <CodeTaskPanel
          questionId={question.id}
          task={practice}
          result={result}
          onChange={onChange}
          answerBlocks={card.data?.answers?.[0]?.content}
          answersLoading={card.isPending}
          answersFailed={card.isError}
          ai={ai.data}
          aiPending={ai.isPending}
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
          followUps={followUps}
          timeUp={timeUp}
          hints={card.data?.hints ?? question.hints}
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
  /** Собеседование «как в компании на грейд»: план и лимиты с сервера, таймер, серверный отчёт. */
  mock?: MockFlow;
}

/** Что режим «как в компании» добавляет к обычному собеседованию. */
export interface MockFlow {
  interview: MockInterview;
  /** Сессия изменилась: итоги по вопросам уходят на сервер. */
  onSessionChange: (session: InterviewSession) => void;
  /** Сохранить итоги и завершить на сервере, затем откроется отчёт. */
  onFinish: (session: InterviewSession) => Promise<void>;
  onExtend: () => void;
  extending: boolean;
  /** Отчёт вместо обычных итогов. */
  results: ReactNode;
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
  mock,
}: InterviewFlowProps) => {
  const navigate = useNavigate();

  const { completed } = useProgress();
  const toggleCompleted = useToggleCompleted();
  const ai = useAIReviewStatus();
  const prefetchQuestion = usePrefetchQuestion();
  const questions = source;
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const [session, setSession] = useState<InterviewSession | null>(
    () =>
      loadSession(sessionKey) ??
      (mock
        ? newSession(
            mock.interview.questions.map((q) => q.question_id),
            { count: 0, order: 'sequential', difficulty: '', onlyNew: false, followUps: mock.interview.follow_ups },
            Date.parse(mock.interview.started_at),
          )
        : null),
  );
  const onSessionChange = mock?.onSessionChange;
  useEffect(() => {
    saveSession(sessionKey, session);
    if (session) onSessionChange?.(session);
  }, [sessionKey, session, onSessionChange]);

  // Таймер: секунды по вопросам копятся в ref и пачками уходят в сессию
  const clock = useRef<Record<string, number> | null>(null);
  if (clock.current === null) {
    clock.current = Object.fromEntries(Object.entries(session?.results ?? {}).map(([id, r]) => [id, r.seconds ?? 0]));
  }
  const [timeUp, setTimeUp] = useState<Set<string>>(() => new Set());
  const [totalOver, setTotalOver] = useState(false);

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
  const mockAnnounced = useRef(false);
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
    const task = findConstructorTask(currentQuestion.content);
    const practiceTask = task ? null : findPracticeTask(currentQuestion.content);
    const line = task
      ? buildQuestionLine(currentIndex, plan.length, revisit, task.mode === 'with_text', task.kind)
      : practiceTask
        ? codeQuestionLine(currentIndex, plan.length, revisit, taskLang(practiceTask))
        : questionLine(currentIndex, plan.length, currentQuestion, revisit);
    if (mock && currentIndex === 0 && !isAnswered(session?.results[currentQuestion.id]) && !mockAnnounced.current) {
      mockAnnounced.current = true;
      const { company_name, grade, questions: qs, total_seconds } = mock.interview;
      bitSay(`${mockStartLine(company_name, grade, qs.length, Math.round(total_seconds / 60)).text} ${line.text}`, 'cheer');
    } else if (startedRef.current && currentIndex === 0) {
      bitSay(`${startLine(startedRef.current).text} ${line.text}`, 'cheer');
      startedRef.current = 0;
    } else bitSay(line.text, line.tone);
    // объявляем только при смене вопроса, не на каждую правку ответа
  }, [currentId, currentIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const showingResults = questionIndex === 'results' && Boolean(session);
  useEffect(() => {
    // в собеседовании «как в компании» итог объявляет отчёт: там вердикт по грейду
    if (!showingResults || !session || mock) return;
    const line = resultsLine(session);
    bitSay(line.text, line.tone);
  }, [showingResults]); // eslint-disable-line react-hooks/exhaustive-deps

  const [finishing, setFinishing] = useState(false);
  const finish = async () => {
    if (mock && session) {
      setFinishing(true);
      try {
        await mock.onFinish({ ...session, finishedAt: Date.now() });
      } finally {
        setFinishing(false);
      }
    }
    setSession((prev) => (prev ? { ...prev, finishedAt: Date.now() } : newSession(plan, DEFAULT_OPTIONS)));
    navigate(`${base}/results`);
  };

  const onTimerEvent = useCallback(
    (event: TimerEvent, id: string) => {
      if (!mock) return;
      const strict = mock.interview.timer_mode === 'strict';
      if (event === 'question-warn') bitSay(QUESTION_WARN_LINE.text, QUESTION_WARN_LINE.tone);
      if (event === 'question-over') {
        const line = strict ? QUESTION_STRICT_LINE : QUESTION_OVER_LINE;
        bitSay(line.text, line.tone);
        updateResult(id, { overtime: true });
        if (strict) setTimeUp((prev) => new Set(prev).add(id));
      }
      if (event === 'total-warn') bitSay(TOTAL_WARN_LINE.text, TOTAL_WARN_LINE.tone);
      if (event === 'total-over') {
        bitSay(TOTAL_OVER_LINE.text, TOTAL_OVER_LINE.tone);
        setTotalOver(true);
      }
    },
    [mock, updateResult],
  );
  const commitSeconds = useCallback(
    (id: string, seconds: number) => {
      // без изменений не трогаем сессию: лишний ререндер и лишний PUT
      setSession((prev) => {
        if (!prev || (prev.results[id]?.seconds ?? 0) === seconds) return prev;
        const old = prev.results[id] ?? { answer: '' };
        return { ...prev, results: { ...prev.results, [id]: { ...old, seconds } } };
      });
    },
    [],
  );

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

  if (mock && (questionIndex === 'setup' || questionIndex === 'start')) return <Navigate to={`${base}/0`} replace />;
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

  if (mock && questionIndex === 'results') return <Frame>{mock.results}</Frame>;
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
  const currentResult = session?.results[currentQuestion.id];
  const currentTask = findConstructorTask(currentQuestion.content);
  const currentPractice = currentTask ? null : findPracticeTask(currentQuestion.content);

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
        {mock?.interview.finished_at ? null : mock ? (
          <InterviewTimer
            currentId={currentQuestion.id}
            mode={mock.interview.timer_mode}
            questionSeconds={mock.interview.question_seconds}
            totalSeconds={mock.interview.total_seconds + mock.interview.extra_seconds}
            clock={clock as MutableRefObject<Record<string, number>>}
            onCommit={commitSeconds}
            onEvent={onTimerEvent}
          />
        ) : (
          session && <ElapsedTimer startedAt={session.startedAt} />
        )}
      </Stack>

      {mock?.interview.finished_at && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => navigate(`${base}/results`)}>
              К отчёту
            </Button>
          }
        >
          Собеседование завершено: можно перечитать ответы, но в отчёт изменения уже не попадут.
        </Alert>
      )}

      {mock && totalOver && (
        <Alert
          severity="warning"
          sx={{ mb: 2.5 }}
          action={
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <Button
                color="inherit"
                size="small"
                disabled={mock.extending || mock.interview.extra_seconds >= MAX_EXTRA_SECONDS}
                onClick={() => {
                  mock.onExtend();
                  setTotalOver(false);
                }}
              >
                Ещё 10 минут
              </Button>
              <Button color="inherit" size="small" variant="outlined" disabled={finishing} onClick={() => void finish()}>
                Завершить и посмотреть отчёт
              </Button>
            </Stack>
          }
        >
          Время собеседования вышло.
        </Alert>
      )}

      <QuestionSteps plan={plan} session={session} currentIndex={currentIndex} onOpen={(i) => navigate(`${base}/${i}`)} />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 280px' }, gap: 3, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          <BitHost role={INTERVIEW_ROLE} fallback={`Вопрос ${currentIndex + 1} из ${plan.length}. Я слушаю.`} />
          <QuestionView
            key={currentQuestion.id}
            question={currentQuestion}
            result={currentResult}
            onChange={(patch) => updateResult(currentQuestion.id, patch)}
            followUps={session?.options.followUps ?? true}
            timeUp={timeUp.has(currentQuestion.id)}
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
              disabled={finishing}
              onClick={() => (isLast ? void finish() : navigate(`${base}/${currentIndex + 1}`))}
            >
              {isLast ? (mock ? 'Завершить' : 'Итоги') : 'Далее'}
            </Button>
          </Stack>
        </Box>
        <Box sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
          <GradeScale
            result={currentResult}
            aiAvailable={aiAvailable}
            build={currentPractice ? 'with_text' : (currentTask?.mode ?? false)}
            kind={currentPractice ? (taskLang(currentPractice) === 'sql' ? 'sql' : 'code') : currentTask?.kind}
            hintsTotal={currentTask || currentPractice ? 0 : (currentQuestion.hints?.length ?? 0)}
          />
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
