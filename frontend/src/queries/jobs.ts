import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api';
import type {
  Application,
  ApplicationInput,
  ApplicationPatch,
  JobDetail,
  JobFilters,
  JobPage,
  JobRun,
  JobsAdminOverview,
  JobsMeta,
  JobSource,
  JobSourceInput,
  JobSourcePatch,
  Queue,
  Resume,
  ResumeInput,
  ResumePatch,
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
};

const PAGE = 30;
// FastAPI ждёт списки как ?regions=us&regions=eu, а не regions[]=us
const listParams = { indexes: null } as const;

/** Только непустые фильтры: короче адрес и ключ кэша. */
export const filterParams = (f: JobFilters) => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (Array.isArray(v) ? v.length : v !== '' && v !== false && v !== 0) out[k] = v;
  }
  if (f.sort === 'score') delete out.sort;
  return out;
};

export const useJobsFeed = (filters: JobFilters) => {
  const params = filterParams(filters);
  return useInfiniteQuery({
    queryKey: jobKeys.feed(params),
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam, signal }) =>
      (await api.get<JobPage>('/jobs', { params: { ...params, limit: PAGE, offset: pageParam }, paramsSerializer: listParams, signal }))
        .data,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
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
    mutationFn: async (filters: JobFilters) => {
      // «Новые», «скрытые» и «совпадение» — фильтры только ленты; очередь их не принимает
      const { q, regions, workplace, roles, companies, min_score, with_salary, mobility, sort } = filters;
      const body = { q, regions, workplace, roles, companies, min_score, with_salary, mobility, sort };
      return (await api.post<Queue>('/jobs/queue/fill', body)).data;
    },
    onSettled: invalidate,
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
