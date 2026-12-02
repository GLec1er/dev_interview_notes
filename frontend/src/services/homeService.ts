import api from './api';

export interface HomeCategory { slug: string; name: string; questions_count: number }
export interface HomeCompany { id: string; slug: string; name: string; logo_url: string | null; questions_count: number }
export interface HomeData {
  stats: { questions_count: number; companies_count: number; companies_with_questions_count: number };
  categories: HomeCategory[];
  companies: HomeCompany[];
}
export const homeService = {
  async getHome(signal?: AbortSignal): Promise<HomeData> {
    const response = await api.get<HomeData>('/home/', { signal });
    return response.data;
  },
};
