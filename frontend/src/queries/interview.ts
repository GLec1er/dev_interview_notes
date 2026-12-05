import { isAxiosError } from 'axios';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import api from '../services/api';
import type { AIReview, AIReviewStatus, FollowUpReply, Question, QuestionListResponse } from '../types';
import { keys } from './keys';

const PAGE_SIZE = 100;

/** Все вопросы компании с текстом: страницами по 100 (`?include=content`), без limit=1000. */
export const useCompanyQuestionsWithContent = (companyId: string | undefined) =>
  useQuery({
    queryKey: keys.companies.questions(companyId ?? '', { include: 'content' }),
    enabled: Boolean(companyId),
    queryFn: async ({ signal }): Promise<Question[]> => {
      const items: Question[] = [];
      for (let page = 1; ; page++) {
        const { data } = await api.get<QuestionListResponse>(`/companies/${companyId}/questions`, {
          signal,
          params: { include: 'content', page_number: page, limit: PAGE_SIZE },
        });
        items.push(...data.items);
        if (data.items.length < PAGE_SIZE || items.length >= data.total) break;
      }
      return items;
    },
  });

const questionQuery = (id: string) => ({
  queryKey: keys.questions.byId(id),
  queryFn: async ({ signal }: { signal?: AbortSignal }): Promise<Question> =>
    (await api.get<Question>(`/questions/${id}`, { signal })).data,
});

/**
 * Вопросы по списку id (шаг роадмапа) в том же порядке. Кэш общий с карточкой интервью,
 * поэтому каждый вопрос грузится один раз.
 */
export const useQuestionsByIds = (ids: string[]) => {
  const results = useQueries({ queries: ids.map((id) => questionQuery(id)) });
  const pending = results.some((r) => r.isPending);
  const data = results.map((r) => r.data).filter((q): q is Question => Boolean(q));
  const key = data.map((q) => q.id).join(',');
  // useQueries отдаёт новый массив на каждый рендер: держим ссылку стабильной, пока состав тот же
  const questions = useMemo(() => data, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { questions, pending, error: results.some((r) => r.isError) };
};

/** Полный вопрос (с опубликованными ответами) для открытой карточки интервью. */
export const useInterviewCard = (id: string | undefined) =>
  useQuery({ ...questionQuery(id ?? ''), enabled: Boolean(id) });

/** Прогревает кэш следующей карточки, чтобы ответ открывался без ожидания. */
export const usePrefetchQuestion = () => {
  const qc = useQueryClient();
  return useCallback((id: string | undefined) => {
    if (id) void qc.prefetchQuery({ ...questionQuery(id), staleTime: 60_000 });
  }, [qc]);
};

/** Включена ли ИИ-проверка и сколько проверок осталось на сегодня. */
export const useAIReviewStatus = () =>
  useQuery({
    queryKey: keys.aiReviewStatus,
    staleTime: 30_000,
    queryFn: async ({ signal }): Promise<AIReviewStatus> => (await api.get<AIReviewStatus>('/me/ai-review/status', { signal })).data,
  });

/** Ключ мутаций, которые ждут ИИ: таймер собеседования на это время останавливается. */
export const AI_MUTATION_KEY = ['ai'] as const;

/** ИИ-оценка ответа. Модель думает до ~45 с, поэтому таймаут больше общего. */
export const useAIReview = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: AI_MUTATION_KEY,
    /** hints — сколько подсказок взято: модель видит их, балл ограничен 10 / 8 / 6. */
    mutationFn: async ({ questionId, answer, hints = 0 }: { questionId: string; answer: string; hints?: number }): Promise<AIReview> =>
      (await api.post<AIReview>(`/questions/${questionId}/ai-review`, hints ? { answer, hints } : { answer }, { timeout: 70_000 })).data,
    onSuccess: (review) =>
      qc.setQueryData<AIReviewStatus>(keys.aiReviewStatus, (old) => (old ? { ...old, used_today: review.used_today, daily_limit: review.daily_limit } : old)),
    onError: () => void qc.invalidateQueries({ queryKey: keys.aiReviewStatus }),
  });
};

/**
 * Ответ на уточняющий вопрос: `answer = null` — «не знаю». Вопрос сервер берёт у себя,
 * `history` — прежние ответы кандидата (на вопрос и прошлые уточнения) для контекста.
 */
export const useFollowUpAnswer = () =>
  useMutation({
    mutationKey: AI_MUTATION_KEY,
    mutationFn: async ({ reviewId, answer, history }: { reviewId: string; answer: string | null; history: string[] }): Promise<FollowUpReply> =>
      (await api.post<FollowUpReply>(`/ai-reviews/${reviewId}/follow-up`, { answer, history }, { timeout: 70_000 })).data,
  });

/** Уточнений больше нет (сервер ответил 409 follow_up_done): ветку закрываем. */
export const isFollowUpDone = (err: unknown) =>
  isAxiosError(err) && (err.response?.data as { code?: string } | undefined)?.code === 'follow_up_done';

export const aiReviewErrorMessage = (err: unknown): string => {
  if (isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: unknown } | undefined)?.detail;
    if (typeof detail === 'string' && err.response && err.response.status !== 422) return detail;
    if (err.response?.status === 422) return 'Ответ пустой или длиннее 5000 символов.';
    if (err.code === 'ECONNABORTED') return 'ИИ отвечает слишком долго. Попробуйте ещё раз.';
  }
  return 'Не удалось проверить ответ. Попробуйте ещё раз.';
};
