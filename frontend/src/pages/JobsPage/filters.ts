import { useCallback, useState } from 'react';
import type { JobFilters } from '../../types/jobs';
import { DEFAULT_FILTERS } from './format';

// v2: подбор (personal) и сортировка по совпадению по умолчанию
const KEY = 'jobs.filters.v2';

const read = (): JobFilters => {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? { ...DEFAULT_FILTERS, ...(JSON.parse(raw) as Partial<JobFilters>) } : DEFAULT_FILTERS;
  } catch {
    return DEFAULT_FILTERS;
  }
};

/** Фильтры ленты живут в sessionStorage: переживают переход в карточку и нужны очереди. */
export const useJobFilters = () => {
  const [filters, setState] = useState<JobFilters>(read);
  const setFilters = useCallback((next: JobFilters | ((prev: JobFilters) => JobFilters)) => {
    setState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      try {
        sessionStorage.setItem(KEY, JSON.stringify(value));
      } catch {
        /* приватный режим: фильтры просто не запомнятся */
      }
      return value;
    });
  }, []);
  return [filters, setFilters] as const;
};
