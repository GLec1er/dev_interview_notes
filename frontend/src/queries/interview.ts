import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import api from '../services/api';
import type { Question, QuestionListResponse } from '../types';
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
