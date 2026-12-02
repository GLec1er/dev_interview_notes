import api from './api';
import type { Company, CompanyCreate, CompanyUpdate, CompanyListResponse, QuestionListResponse } from '../types';

export const companyService = {
  async getCompanies(
    pageNumber: number = 1,
    limit: number = 10,
    sortBy: string = 'name',
    sortDir: string = 'asc',
    include_inactive: boolean = false,
  ): Promise<CompanyListResponse> {
    const params = new URLSearchParams();
    params.append('page_number', pageNumber.toString());
    params.append('limit', limit.toString());
    params.append('sort_by', sortBy);
    params.append('sort_dir', sortDir);
    params.append('include_inactive', include_inactive.toString());

    const response = await api.get(`/companies/?${params.toString()}`);
    return response.data;
  },

  async getCompaniesWithQuestions(
    pageNumber: number = 1,
    limit: number = 10,
    include_inactive: boolean = false,
    level: string = '',
    options: { q?: string; hasQuestions?: boolean; signal?: AbortSignal } = {},
  ): Promise<CompanyListResponse> {
    const params = new URLSearchParams();
    params.append('page_number', pageNumber.toString());
    params.append('limit', limit.toString());
    params.append('include_inactive', include_inactive.toString());
    if (level) {
      params.append('level', level);
    }
    if (options.q?.trim()) params.append('q', options.q.trim());
    if (options.hasQuestions !== undefined) params.append('has_questions', String(options.hasQuestions));

    const response = await api.get(`/companies/with-questions?${params.toString()}`, { signal: options.signal });
    return response.data;
  },

  async getCompany(companyId: string): Promise<Company> {
    const response = await api.get(`/companies/${companyId}`);
    return response.data;
  },

  async createCompany(data: CompanyCreate): Promise<Company> {
    const response = await api.post('/companies/', data);
    return response.data;
  },

  async updateCompany(companyId: string, data: CompanyUpdate): Promise<Company> {
    const response = await api.patch(`/companies/${companyId}`, data);
    return response.data;
  },

  async deleteCompany(companyId: string): Promise<void> {
    await api.delete(`/companies/${companyId}`);
  },

  async getAllCompanyQuestions(companyId: string): Promise<QuestionListResponse> {
    const first = await this.getCompanyQuestions(companyId, 1, 1000);
    const items = [...first.items];
    for (let page = 2; items.length < first.total; page++) {
      const next = await this.getCompanyQuestions(companyId, page, 1000);
      if (!next.items.length) break;
      items.push(...next.items);
    }
    return { items, total: first.total };
  },

  async getCompanyQuestions(
    companyId: string,
    pageNumber: number = 1,
    limit: number = 10,
  ): Promise<QuestionListResponse> {
    const params = new URLSearchParams();
    params.append('page_number', pageNumber.toString());
    params.append('limit', limit.toString());

    const response = await api.get(`/companies/${companyId}/questions?${params.toString()}`);
    return response.data;
  },
};
