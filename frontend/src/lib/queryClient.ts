import { QueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';

const MINUTE = 60_000;

/** Единый клиент: данные свежие 30 с, справочники кэшируются дольше (см. queries/*). */
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * MINUTE,
        retry: (failureCount, error) => {
          // 4xx — ответ сервера, повтор бесполезен; сеть и 5xx повторяем один раз
          if (isAxiosError(error) && error.response && error.response.status < 500) return false;
          return failureCount < 1;
        },
        refetchOnWindowFocus: false,
      },
    },
  });

export const queryClient = createQueryClient();

/**
 * Сброс данных прошлого пользователя (вместо queryClient.clear()): запрос `auth/me` остаётся
 * в кэше, потому что на него подписан AuthProvider — после clear() его наблюдатель
 * отсоединяется от удалённого запроса и не видит нового значения.
 */
export const resetUserData = (qc: QueryClient, me: readonly unknown[], user: unknown) => {
  qc.setQueryData(me, user);
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== me[0] });
};
