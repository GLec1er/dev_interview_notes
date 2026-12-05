import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { useAuth } from '../context/auth-context';
import type { Access } from '../types';
import { keys } from './keys';

// Отдельный модуль: шапка входит в начальный бандл, а остальной биллинг грузится лениво.

/** Платные функции и подписка текущего пользователя. Для гостя запрос не выполняется. */
export const useAccess = () => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: keys.access,
    enabled: isAuthenticated,
    staleTime: 60_000,
    queryFn: async ({ signal }) => (await api.get<Access>('/me/access', { signal })).data,
  });
};

/** Шапка рендерится на каждой странице, поэтому неполный ответ не должен её ронять. */
export const hasFeature = (access: Access | undefined, feature: string) => Array.isArray(access?.features) && access.features.includes(feature);
