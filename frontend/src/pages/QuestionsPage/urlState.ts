import { z } from 'zod';

export const LIMITS = [5, 10, 20, 50] as const;
export const DEFAULT_LIMIT = 10;
export const DEFAULT_SORT_BY = 'updated_at';
export const DEFAULT_SORT_DIR = 'desc';
export const SORT_FIELDS = ['updated_at', 'created_at', 'title', 'difficulty'] as const;
export const MAX_QUERY_LENGTH = 200;

/**
 * Статус изучения: '' — все, due — пора повторить сегодня (интервальное повторение), new — без отметки,
 * review — «частично» или «не прошёл», done — прошёл, todo — всё, что ещё не пройдено (старые ссылки ?status=todo).
 */
export const STATUSES = ['due', 'new', 'review', 'done', 'todo'] as const;
export type Status = '' | (typeof STATUSES)[number];

export interface ListState {
  category: string;
  q: string;
  difficulty: '' | 'easy' | 'medium' | 'hard';
  status: Status;
  sort: string;
  dir: 'asc' | 'desc';
  page: number;
  limit: number;
}

export const DEFAULT_STATE: ListState = {
  category: '',
  q: '',
  difficulty: '',
  status: '',
  sort: DEFAULT_SORT_BY,
  dir: DEFAULT_SORT_DIR,
  page: 1,
  limit: DEFAULT_LIMIT,
};

/** Каждое поле валидируется отдельно: мусор в одном параметре не ломает остальные. */
const fields = {
  category: z.string().trim().min(1).max(100),
  q: z.string().trim().min(1).max(MAX_QUERY_LENGTH),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  status: z.enum(STATUSES),
  sort: z.enum(SORT_FIELDS),
  dir: z.enum(['asc', 'desc']),
  page: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100_000)),
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .refine((n) => (LIMITS as readonly number[]).includes(n)),
};

const read = <K extends keyof typeof fields>(params: URLSearchParams, key: K): z.output<(typeof fields)[K]> | undefined => {
  const raw = params.get(key);
  if (raw === null) return undefined;
  const parsed = (fields[key] as z.ZodType).safeParse(raw);
  return parsed.success ? (parsed.data as z.output<(typeof fields)[K]>) : undefined;
};

export const parseListState = (params: URLSearchParams): ListState => {
  return {
    category: read(params, 'category') ?? DEFAULT_STATE.category,
    q: read(params, 'q') ?? DEFAULT_STATE.q,
    difficulty: read(params, 'difficulty') ?? DEFAULT_STATE.difficulty,
    status: read(params, 'status') ?? DEFAULT_STATE.status,
    sort: read(params, 'sort') ?? DEFAULT_STATE.sort,
    dir: read(params, 'dir') ?? DEFAULT_STATE.dir,
    page: read(params, 'page') ?? DEFAULT_STATE.page,
    limit: read(params, 'limit') ?? DEFAULT_STATE.limit,
  };
};

/** Пишет в URL только значения, отличные от значений по умолчанию; чужие параметры сохраняются. */
export const serializeListState = (state: ListState, base: URLSearchParams = new URLSearchParams()): URLSearchParams => {
  const next = new URLSearchParams(base);
  for (const key of Object.keys(fields)) next.delete(key);
  if (state.category) next.set('category', state.category);
  if (state.q.trim()) next.set('q', state.q.trim());
  if (state.difficulty) next.set('difficulty', state.difficulty);
  if (state.status) next.set('status', state.status);
  if (state.sort !== DEFAULT_SORT_BY) next.set('sort', state.sort);
  if (state.dir !== DEFAULT_SORT_DIR) next.set('dir', state.dir);
  if (state.page > 1) next.set('page', String(state.page));
  if (state.limit !== DEFAULT_LIMIT) next.set('limit', String(state.limit));
  return next;
};

/**
 * Применяет изменение к состоянию. Любое изменение, кроме самой страницы, сбрасывает page на 1.
 */
export const applyPatch = (state: ListState, patch: Partial<ListState>): ListState => {
  const next = { ...state, ...patch };
  if (!('page' in patch)) next.page = 1;
  return next;
};

export const hasActiveFilters = (s: ListState) =>
  Boolean(s.category || s.q || s.difficulty || s.status || s.sort !== DEFAULT_SORT_BY || s.dir !== DEFAULT_SORT_DIR);

/** Параметры API для статуса изучения. */
export const statusFilter = (status: Status): { progress?: 'new' | 'review' | 'passed' | 'due'; isCompleted?: boolean } =>
  status === 'todo' ? { isCompleted: false } : status === 'done' ? { progress: 'passed' } : status ? { progress: status } : {};
