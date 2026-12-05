import { keepPreviousData, useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { categoryService } from '../services/categoryService';
import type { Category, Question, QuestionDetail, QuestionListResponse } from '../types';
import { keys } from './keys';

const MINUTE = 60_000;

export interface QuestionListFilters {
  page: number;
  limit: number;
  q?: string;
  difficulty?: string;
  categoryId?: string;
  isCompleted?: boolean;
  /** Степень знания: new — без отметки, review — частично или не прошёл, passed — прошёл */
  progress?: 'new' | 'review' | 'passed' | 'due';
  sortBy?: string;
  sortDir?: string;
  /** Админка: показывать и неопубликованные */
  published?: boolean;
  include?: 'content';
  excludeInactiveCategories?: boolean;
}

export const fetchQuestionList = async (f: QuestionListFilters, signal?: AbortSignal): Promise<QuestionListResponse> => {
  const { data } = await api.get<QuestionListResponse>('/questions/', {
    signal,
    params: {
      page_number: f.page,
      limit: f.limit,
      sort_by: f.sortBy ?? 'created_at',
      sort_dir: f.sortDir ?? 'desc',
      is_published: f.published,
      difficulty: f.difficulty || undefined,
      category_id: f.categoryId || undefined,
      q: f.q?.trim() || undefined,
      is_completed: f.isCompleted,
      progress: f.progress,
      include: f.include,
      exclude_inactive_categories: f.excludeInactiveCategories,
    },
  });
  return data;
};

/** Страница вопросов; прошлая страница остаётся на экране, пока грузится новая. */
export const useQuestionList = (filters: QuestionListFilters, enabled = true) =>
  useQuery({
    queryKey: keys.questions.list(filters),
    queryFn: ({ signal }) => fetchQuestionList(filters, signal),
    placeholderData: keepPreviousData,
    enabled,
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

/** Карточка вопроса по slug (или по id для старых ссылок) с ответами и соседями. */
export const useQuestionDetail = (slugOrId: string | undefined) =>
  useQuery({
    queryKey: keys.questions.bySlug(slugOrId ?? ''),
    enabled: Boolean(slugOrId),
    queryFn: async ({ signal }): Promise<QuestionDetail> => {
      const path = isUuid(slugOrId!) ? `/questions/${slugOrId}` : `/questions/by-slug/${encodeURIComponent(slugOrId!)}`;
      return (await api.get<QuestionDetail>(path, { signal })).data;
    },
  });

/** Полный вопрос по id (форма редактирования в админке, ответы в режиме интервью). */
export const useQuestionById = (id: string | undefined, enabled = true) =>
  useQuery({
    queryKey: keys.questions.byId(id ?? ''),
    enabled: Boolean(id) && enabled,
    queryFn: async ({ signal }): Promise<Question> => (await api.get<Question>(`/questions/${id}`, { signal })).data,
  });

/** Справочник категорий: меняется редко, кэшируется на 10 минут. */
export const useCategories = (opts: { includeInactive?: boolean } = {}) =>
  useQuery({
    queryKey: keys.categories(opts),
    staleTime: 10 * MINUTE,
    queryFn: async (): Promise<Category[]> => (await categoryService.getCategories(1, 100, opts.includeInactive ?? false)).items,
  });
