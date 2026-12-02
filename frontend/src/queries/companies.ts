import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import { companyService } from '../services/companyService';
import type { Company, CompanyListResponse, Question } from '../types';
import { keys } from './keys';
import { useToggleCompleted } from './progress';

export interface CompanyListFilters {
  page: number;
  limit: number;
  q?: string;
  hasQuestions?: boolean;
}

/** Страница компаний; номер страницы возвращается вместе с ответом, чтобы подпись диапазона не «прыгала». */
export const useCompanyList = (filters: CompanyListFilters) =>
  useQuery({
    queryKey: keys.companies.list(filters),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }): Promise<CompanyListResponse & { page: number }> => {
      const data = await companyService.getCompaniesWithQuestions(filters.page, filters.limit, false, '', {
        q: filters.q || undefined,
        hasQuestions: filters.hasQuestions || undefined,
        signal,
      });
      return { ...data, page: filters.page };
    },
  });

export const useCompany = (id: string | undefined) =>
  useQuery({
    queryKey: keys.companies.one(id ?? ''),
    enabled: Boolean(id),
    queryFn: async ({ signal }): Promise<Company> => (await api.get<Company>(`/companies/${id}`, { signal })).data,
  });

const QUESTIONS_PAGE = 100;

/**
 * Лёгкие вопросы компании (без content и answers): обычно один запрос на 100 штук;
 * дополнительные страницы запрашиваются только если вопросов больше.
 */
export const useCompanyQuestions = (id: string | undefined) =>
  useQuery({
    queryKey: keys.companies.questions(id ?? ''),
    enabled: Boolean(id),
    queryFn: async ({ signal }): Promise<{ items: Question[]; total: number }> => {
      const get = async (page: number) =>
        (await api.get<{ items: Question[]; total: number }>(`/companies/${id}/questions`, { signal, params: { page_number: page, limit: QUESTIONS_PAGE } })).data;
      const first = await get(1);
      const items = [...first.items];
      for (let page = 2; items.length < first.total; page++) {
        const next = await get(page);
        if (!next.items.length) break;
        items.push(...next.items);
      }
      return { items, total: first.total };
    },
  });

/** Отметка «выполнено» + пересчёт счётчиков прогресса в списке компаний. */
export const useToggleCompletedWithCompanies = () => {
  const qc = useQueryClient();
  const toggle = useToggleCompleted();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.companies.all });
  return {
    ...toggle,
    mutateAsync: (vars: { id: string; on: boolean }) => toggle.mutateAsync(vars).finally(refresh),
  };
};
