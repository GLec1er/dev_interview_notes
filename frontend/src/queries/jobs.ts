import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import type {
  Application,
  ApplicationInput,
  ApplicationPatch,
  FeedQuery,
  Funnel,
  JobDetail,
  JobFilters,
  JobPage,
  JobPrepare,
  JobRun,
  JobsAdminOverview,
  JobsMeta,
  JobSource,
  JobSourceInput,
  JobSourcePatch,
  LetterAI,
  MatchProfile,
  MatchProfileOut,
  Preferences,
  Queue,
  Resume,
  ResumeImport,
  ResumeInput,
  ResumePatch,
  SavedSearch,
} from '../types/jobs';
import { keys } from './keys';

// Ключи раздела живут в его чанке, а не в общем keys.ts: тот грузится на старте
const jobKeys = {
  all: ['jobs'] as const,
  feed: (filters: object) => ['jobs', 'feed', filters] as const,
  meta: ['jobs', 'meta'] as const,
  posting: (id: string) => ['jobs', 'posting', id] as const,
  resumes: ['jobs', 'resumes'] as const,
  applications: (view: string) => ['jobs', 'applications', view] as const,
  queue: ['jobs', 'queue'] as const,
  prepare: (id: string, resumeId: string | null) => ['jobs', 'prepare', id, resumeId] as const,
  searches: ['jobs', 'searches'] as const,
  preferences: ['jobs', 'preferences'] as const,
  profile: ['jobs', 'profile'] as const,
  funnel: (filters: object) => ['jobs', 'funnel', filters] as const,
};

export const FEED_PAGE = 20;
// FastAPI ждёт списки как ?regions=us&regions=eu, а не regions[]=us
const listParams = { indexes: null } as const;

/** Только непустые фильтры: короче адрес и ключ кэша. */
export const filterParams = (f: JobFilters) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (Array.isArray(v) ? v.length : v !== '' && v !== false && v !== 0) out[k] = v;
  }
  if (f.sort === 'score') delete out.sort;
  if (f.view === 'all') delete out.view;
  // Ось и валюта имеют смысл только в своей подборке
  if (f.view !== 'move') delete out.move_axis;
  if (f.view !== 'fx') delete out.currency;
  return out;
};

/** Фильтры, которые принимает очередь и хранит сохранённый поиск. */
export const feedQuery = (f: JobFilters): FeedQuery => ({
  q: f.q || null,
  regions: f.regions,
  countries: f.countries,
  workplace: f.workplace,
  roles: f.roles,
  companies: f.companies,
  min_score: f.min_score,
  with_salary: f.with_salary,
  mobility: f.mobility,
  view: f.view,
  move_axis: f.view === 'move' && f.move_axis ? f.move_axis : null,
  currency: f.view === 'fx' && f.currency ? f.currency : null,
  sort: f.sort,
  personal: f.personal,
});

/** Страница ленты (с 1). Вместе с вакансиями приходят счётчики стран для карты. */
export const useJobsFeed = (filters: JobFilters, page: number) => {
  const params = filterParams(filters);
  return useQuery({
    queryKey: jobKeys.feed({ ...params, page }),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      (
        await api.get<JobPage>('/jobs', {
          params: { ...params, limit: FEED_PAGE, offset: (page - 1) * FEED_PAGE },
          paramsSerializer: listParams,
          signal,
        })
      ).data,
  });
};

export const useJobsMeta = () =>
  useQuery({
    queryKey: jobKeys.meta,
    staleTime: 60_000,
    queryFn: async ({ signal }) => (await api.get<JobsMeta>('/jobs/meta', { signal })).data,
  });

export const useJob = (id: string | undefined) =>
  useQuery({
    queryKey: jobKeys.posting(id ?? ''),
    enabled: !!id,
    retry: false,
    queryFn: async ({ signal }) => (await api.get<JobDetail>(`/jobs/postings/${id}`, { signal })).data,
  });

/** После любого действия с вакансией обновляем ленту, очередь и трекер. */
const useInvalidateJobs = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: jobKeys.all });
};

export const useHideJob = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: async ({ id, hidden }: { id: string; hidden: boolean }) =>
      hidden ? api.post(`/jobs/postings/${id}/hide`) : api.delete(`/jobs/postings/${id}/hide`),
    onSettled: invalidate,
  });
};

/** Ответы подбора; onboarded=false — пользователь ещё не проходил знакомство с разделом. */
export const useMatchProfile = () =>
  useQuery({
    queryKey: jobKeys.profile,
    staleTime: 60_000,
    queryFn: async ({ signal }) => (await api.get<MatchProfileOut>('/jobs/profile', { signal })).data,
  });

export const useSaveMatchProfile = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: MatchProfile) => (await api.put<MatchProfileOut>('/jobs/profile', data)).data,
    onSuccess: async (data) => {
      qc.setQueryData(jobKeys.profile, data);
      // Лента и очередь с personal=true зависят от ответов
      await qc.invalidateQueries({ queryKey: ['jobs', 'feed'] });
    },
  });
};

// ==================== Резюме ====================

export const useResumes = () =>
  useQuery({
    queryKey: jobKeys.resumes,
    queryFn: async ({ signal }) => (await api.get<Resume[]>('/jobs/resumes', { signal })).data,
  });

export const useSaveResume = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: string; data: ResumeInput | ResumePatch }) =>
      id ? (await api.patch<Resume>(`/jobs/resumes/${id}`, data)).data : (await api.post<Resume>('/jobs/resumes', data)).data,
    onSettled: invalidate,
  });
};

export const useDeleteResume = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({ mutationFn: (id: string) => api.delete(`/jobs/resumes/${id}`), onSettled: invalidate });
};

// ==================== Очередь и трекер ====================

export const useApplications = (view: 'active' | 'closed' | 'all') =>
  useQuery({
    queryKey: jobKeys.applications(view),
    queryFn: async ({ signal }) => (await api.get<Application[]>('/jobs/applications', { params: { view }, signal })).data,
  });

export const useQueue = () =>
  useQuery({
    queryKey: jobKeys.queue,
    queryFn: async ({ signal }) => (await api.get<Queue>('/jobs/queue', { signal })).data,
  });

export const useAddApplication = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: async (data: ApplicationInput) => (await api.post<Application>('/jobs/applications', data)).data,
    onSettled: invalidate,
  });
};

export const useUpdateApplication = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: ApplicationPatch }) =>
      (await api.patch<Application>(`/jobs/applications/${id}`, data)).data,
    onSettled: invalidate,
  });
};

export const useDeleteApplication = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({ mutationFn: (id: string) => api.delete(`/jobs/applications/${id}`), onSettled: invalidate });
};

export const useFillQueue = () => {
  const invalidate = useInvalidateJobs();
  return useMutation({
    // «Новые», «скрытые» и «совпадение» — фильтры только ленты; очередь их не принимает
    mutationFn: async (filters: JobFilters) => (await api.post<Queue>('/jobs/queue/fill', feedQuery(filters))).data,
    onSettled: invalidate,
  });
};

export const usePreferences = () =>
  useQuery({
    queryKey: jobKeys.preferences,
    queryFn: async ({ signal }) => (await api.get<Preferences>('/jobs/preferences', { signal })).data,
  });

export const useSavePreferences = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { auto_queue: boolean; search_id: string | null }) => (await api.put<Preferences>('/jobs/preferences', data)).data,
    onSuccess: (data) => qc.setQueryData(jobKeys.preferences, data),
  });
};

export const useFunnel = (filters: { country?: string; source?: string; resume_id?: string }) =>
  useQuery({
    queryKey: jobKeys.funnel(filters),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => (await api.get<Funnel>('/jobs/funnel', { params: filters, signal })).data,
  });

// ==================== Подготовка отклика ====================

export const usePrepare = (postingId: string | undefined, resumeId: string | null) =>
  useQuery({
    queryKey: jobKeys.prepare(postingId ?? '', resumeId),
    enabled: !!postingId,
    retry: false,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) =>
      (await api.get<JobPrepare>(`/jobs/postings/${postingId}/prepare`, { params: resumeId ? { resume_id: resumeId } : {}, signal })).data,
  });

export const useLetterAI = (postingId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { resume_id: string | null; notes: string }) =>
      // ИИ отвечает дольше обычного таймаута клиента
      (await api.post<LetterAI>(`/jobs/postings/${postingId}/letter-ai`, data, { timeout: 70_000 })).data,
    // Счётчик ИИ показан в подготовке — обновляем его
    onSettled: () => qc.invalidateQueries({ queryKey: ['jobs', 'prepare', postingId] }),
  });
};

export const useImportResume = () =>
  useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.append('file', file);
      // multipart явно: у клиента по умолчанию JSON
      return (await api.post<ResumeImport>('/jobs/resumes/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
  });

// ==================== Сохранённые поиски ====================

export const useSearches = () =>
  useQuery({
    queryKey: jobKeys.searches,
    queryFn: async ({ signal }) => (await api.get<SavedSearch[]>('/jobs/searches', { signal })).data,
  });

export const useSaveSearch = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { name: string; filters: FeedQuery }) => (await api.post<SavedSearch>('/jobs/searches', data)).data,
    onSettled: () => qc.invalidateQueries({ queryKey: jobKeys.searches }),
  });
};

export const useDeleteSearch = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/jobs/searches/${id}`),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: jobKeys.searches }), qc.invalidateQueries({ queryKey: jobKeys.preferences })]),
  });
};

// ==================== Админка ====================

const runActive = (o?: JobsAdminOverview) => !!o?.runs.some((r) => r.status === 'queued' || r.status === 'running');

/** Сводка сбора; пока запуск в очереди или идёт — опрашиваем каждые 5 секунд. */
export const useJobsAdmin = () =>
  useQuery<JobsAdminOverview>({
    queryKey: keys.admin('jobs', { view: 'overview' }),
    refetchInterval: (query) => (runActive(query.state.data) ? 5_000 : false),
    queryFn: async ({ signal }) => (await api.get<JobsAdminOverview>('/admin/jobs', { signal })).data,
  });

export const useJobSources = (filters: { q?: string; status?: string; enabled?: boolean; platform?: string }) =>
  useQuery({
    queryKey: keys.admin('jobs', { view: 'sources', ...filters }),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => (await api.get<JobSource[]>('/admin/jobs/sources', { params: filters, signal })).data,
  });

const useInvalidateAdminJobs = () => {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: keys.admin('jobs') }), qc.invalidateQueries({ queryKey: jobKeys.all })]);
};

export const useStartRun = () => {
  const invalidate = useInvalidateAdminJobs();
  return useMutation({
    mutationFn: async (sourceIds?: number[]) => (await api.post<JobRun>('/admin/jobs/runs', { source_ids: sourceIds ?? null })).data,
    onSettled: invalidate,
  });
};

export const useSaveSource = () => {
  const invalidate = useInvalidateAdminJobs();
  return useMutation({
    mutationFn: async ({ id, data }: { id?: number; data: JobSourceInput | JobSourcePatch }) =>
      id
        ? (await api.patch<JobSource>(`/admin/jobs/sources/${id}`, data)).data
        : (await api.post<JobSource>('/admin/jobs/sources', data)).data,
    onSettled: invalidate,
  });
};
