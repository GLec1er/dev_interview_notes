import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { answerService } from '../services/answerService';
import { companyService } from '../services/companyService';
import { userService } from '../services/userService';
import { questionService } from '../services/questionService';
import type { AIAdminSettings, AIAdminSettingsUpdate, AITestResult, Answer, AnswerCreate, CompanyCreate, CompanyUpdate, QuestionCreate, QuestionUpdate, UserUpdate } from '../types';
import { keys } from './keys';
import { fetchQuestionList } from './questions';

/** Мутации вопросов админки: после любой из них сбрасываем весь префикс `questions`. */
export const useSaveQuestion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: QuestionCreate | QuestionUpdate }) =>
      id ? questionService.updateQuestion(id, data as QuestionUpdate) : questionService.createQuestion(data as QuestionCreate),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.questions.all }),
  });
};

export const useDeleteQuestion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => questionService.deleteQuestion(id),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.questions.all }),
  });
};

/** Серверный поиск вопросов для выбора (`GET /questions/?q=…&limit=20`). */
export const useQuestionSearch = (q: string) =>
  useQuery({
    queryKey: keys.admin('question-search', { q }),
    queryFn: ({ signal }) => fetchQuestionList({ page: 1, limit: 20, q, published: undefined }, signal).then((r) => r.items),
    staleTime: 30_000,
  });

/** Ответы выбранного вопроса (админ видит и черновики). */
export const useAdminAnswers = (questionId: string | undefined) =>
  useQuery({
    queryKey: keys.admin('answers', { questionId }),
    enabled: Boolean(questionId),
    queryFn: (): Promise<Answer[]> => answerService.getAnswers(questionId!),
  });

export const useSaveAnswer = (questionId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: AnswerCreate }) =>
      id ? answerService.updateAnswer(questionId!, id, data) : answerService.createAnswer(questionId!, data),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.admin('answers', { questionId }) });
      void qc.invalidateQueries({ queryKey: keys.questions.all });
    },
  });
};

export const useDeleteAnswer = (questionId: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => answerService.deleteAnswer(questionId!, id),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.admin('answers', { questionId }) });
      void qc.invalidateQueries({ queryKey: keys.questions.all });
    },
  });
};

/** Значение, которое «догоняет» входное с задержкой (поиск по `q`: 300 мс). */
export const useDebouncedValue = <T,>(value: T, delay = 300): T => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
};

export const ADMIN_PAGE_SIZES = [10, 25, 50, 100];

export interface AdminPageParams {
  page: number;
  limit: number;
  q?: string;
}

export type AdminUserStatus = 'active' | 'blocked' | 'locked' | 'admins' | 'no_mfa_admins';
export type AdminUserSort = 'created_at' | 'last_seen_at' | 'last_login' | 'email';

/** Пользователи: серверная пагинация, поиск, сортировка и быстрый фильтр (`GET /users/`). */
export const useAdminUsers = ({
  page,
  limit,
  q,
  status,
  sortBy = 'created_at',
  sortDir = 'desc',
}: AdminPageParams & { status?: AdminUserStatus | ''; sortBy?: AdminUserSort; sortDir?: 'asc' | 'desc' }) =>
  useQuery({
    queryKey: keys.admin('users', { page, limit, q: q?.trim() || '', status: status || '', sortBy, sortDir }),
    queryFn: ({ signal }) => userService.getUsers(page, limit, sortBy, sortDir, { q, signal, status: status || undefined }),
    placeholderData: keepPreviousData,
  });

export const useUpdateUser = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UserUpdate }) => userService.updateUser(id, data),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
};

export const useToggleUserActive = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => userService.toggleUserActive(id, isActive),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
};

export const useDeleteUser = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => userService.deleteUser(id),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
};

/** Компании админки с числом вопросов: серверная пагинация и поиск. */
export const useAdminCompanies = ({ page, limit, q }: AdminPageParams) =>
  useQuery({
    queryKey: keys.admin('companies', { page, limit, q: q?.trim() || '' }),
    queryFn: ({ signal }) => companyService.getCompaniesWithQuestions(page, limit, false, '', { q, signal }),
    placeholderData: keepPreviousData,
  });

const invalidateCompanies = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ['admin', 'companies'] }),
    qc.invalidateQueries({ queryKey: ['admin', 'company-search'] }),
    qc.invalidateQueries({ queryKey: keys.companies.all }),
  ]);

export const useSaveCompany = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: CompanyCreate | CompanyUpdate }) =>
      id ? companyService.updateCompany(id, data as CompanyUpdate) : companyService.createCompany(data as CompanyCreate),
    onSettled: () => invalidateCompanies(qc),
  });
};

export const useDeleteCompany = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => companyService.deleteCompany(id),
    onSettled: () => invalidateCompanies(qc),
  });
};

/** Автокомплит компаний для привязки к вопросу (`GET /companies/?q=…&limit=20`). */
export const useCompanySearch = (q: string, enabled = true) =>
  useQuery({
    queryKey: keys.admin('company-search', { q: q.trim() }),
    enabled,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => companyService.searchCompanies(q, 20, signal),
  });

/** Настройки ИИ-проверки и расходы. */
export const useAISettings = () =>
  useQuery({
    queryKey: keys.admin('ai-settings'),
    queryFn: async ({ signal }) => (await api.get<AIAdminSettings>('/admin/ai-settings', { signal })).data,
  });

export const useUpdateAISettings = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: AIAdminSettingsUpdate) => (await api.put<AIAdminSettings>('/admin/ai-settings', data)).data,
    onSuccess: (data) => qc.setQueryData(keys.admin('ai-settings'), data),
    // у пользователей кнопка «Проверить с ИИ» зависит от этих настроек
    onSettled: () => qc.invalidateQueries({ queryKey: keys.aiReviewStatus }),
  });
};

/** Короткий запрос к провайдеру: работает ли ключ (сохранённый или только что введённый) и модель. */
export const useTestAISettings = () =>
  useMutation({
    mutationFn: async (data: { api_key?: string; model?: string }) =>
      (await api.post<AITestResult>('/admin/ai-settings/test', data, { timeout: 60_000 })).data,
  });
