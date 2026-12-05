import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Box, CircularProgress, Container } from '@mui/material';
import { QuizOutlined as QuizIcon } from '@mui/icons-material';
import { useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { EmptyState } from '../components/ui';
import { MockReportView } from '../components/interview/MockReport';
import { answerPayload, payloadKey } from '../components/interview/mockSync';
import type { InterviewSession } from '../components/interview/session';
import { useQuestionsByIds } from '../queries/interview';
import { keys } from '../queries/keys';
import { saveMockAnswer, useExtendMock, useFinishMock, useMockInterview } from '../queries/mockInterview';
import { InterviewFlow, type MockFlow } from './InterviewModePage';

/** Как часто итоги по вопросам уходят на сервер, пока идёт собеседование. */
const SYNC_DELAY_MS = 1500;

/**
 * Собеседование «как в компании X на грейд Y»: `/companies/:companyId/mock/:mockId/:questionIndex`.
 * План и лимиты — с сервера, ответы и черновики — в localStorage, итоги по вопросам
 * уходят на сервер (без текста ответа), отчёт строит сервер.
 */
export const MockInterviewPage = () => {
  const { companyId, mockId, questionIndex } = useParams<{ companyId: string; mockId: string; questionIndex: string }>();
  const qc = useQueryClient();
  const mockQuery = useMockInterview(mockId);
  const interview = mockQuery.data;
  const ids = useMemo(() => interview?.questions.map((q) => q.question_id) ?? [], [interview]);
  const { questions, pending } = useQuestionsByIds(ids);
  const extend = useExtendMock(mockId);
  const finishMock = useFinishMock(mockId);

  // Что уже лежит на сервере: подписи итогов по вопросам
  const sent = useRef<Map<string, string>>(new Map());
  const queued = useRef<InterviewSession | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!interview || sent.current.size) return;
    for (const q of interview.questions) {
      sent.current.set(
        q.question_id,
        payloadKey({
          review_id: q.review_id,
          score: q.review_id ? null : q.self_mark ? null : q.score,
          self_mark: q.self_mark,
          answered: q.answered,
          revealed: q.revealed,
          seconds_spent: q.seconds_spent,
          overtime: q.overtime,
          gaps: q.gaps,
        }),
      );
    }
  }, [interview]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const session = queued.current;
    if (!session || !mockId) return;
    queued.current = null;
    const jobs = session.ids.map(async (id) => {
      const payload = answerPayload(session.results[id]);
      const key = payloadKey(payload);
      if (sent.current.get(id) === key) return;
      sent.current.set(id, key);
      try {
        await saveMockAnswer(mockId, id, payload);
      } catch {
        sent.current.delete(id); // повторим при следующем изменении или на финише
      }
    });
    await Promise.all(jobs);
  }, [mockId]);

  // после завершения отчёт зафиксирован: итоги на сервер больше не шлём
  const finished = Boolean(interview?.finished_at);
  const onSessionChange = useCallback(
    (session: InterviewSession) => {
      if (finished) return;
      queued.current = session;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SYNC_DELAY_MS);
    },
    [flush, finished],
  );
  // уход со страницы: отправляем то, что накопилось
  useEffect(() => () => void flush(), [flush]);

  const { mutateAsync: finishAsync } = finishMock;
  const onFinish = useCallback(
    async (session: InterviewSession) => {
      queued.current = session;
      await flush();
      await finishAsync();
      void qc.invalidateQueries({ queryKey: keys.progress });
    },
    [flush, finishAsync, qc],
  );
  const { mutate: extendMutate, isPending: extending } = extend;
  const onExtend = useCallback(() => extendMutate(), [extendMutate]);

  const mock = useMemo<MockFlow | undefined>(
    () =>
      interview && {
        interview,
        onSessionChange,
        onFinish,
        onExtend,
        extending,
        results: <MockReportView interviewId={interview.id} companyId={interview.company_id} />,
      },
    [interview, onSessionChange, onFinish, onExtend, extending],
  );

  if (mockQuery.isError) {
    return (
      <Container maxWidth="md" sx={{ pt: 6 }}>
        <EmptyState icon={<QuizIcon />} title="Собеседование не найдено" description="Возможно, ссылка устарела. Начните новое со страницы компании." />
      </Container>
    );
  }
  if (!interview || (pending && questionIndex !== 'results')) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }
  return (
    <InterviewFlow
      sessionKey={`mock:${interview.id}`}
      questionIndex={questionIndex}
      questions={questions}
      loading={false}
      base={`/companies/${companyId}/mock/${interview.id}`}
      backUrl={`/companies/${companyId}/questions`}
      backLabel="К вопросам компании"
      emptyText="В этом собеседовании нет вопросов."
      mock={mock}
    />
  );
};
