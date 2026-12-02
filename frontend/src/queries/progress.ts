import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/auth-context';
import api from '../services/api';
import { questionCompletionService } from '../services/questionCompletionService';
import { favoriteService } from '../services/favoriteService';
import type { MyProgress } from '../types';
import { keys } from './keys';

const EMPTY: MyProgress = { completed_ids: [], favorite_ids: [] };

/** Один запрос вместо проверки каждого вопроса: идентификаторы пройденных и избранных. */
export const useProgress = () => {
  const { isAuthenticated } = useAuth();
  const query = useQuery({
    queryKey: keys.progress,
    enabled: isAuthenticated,
    queryFn: async ({ signal }) => (await api.get<MyProgress>('/me/progress', { signal })).data,
  });
  const data = query.data ?? EMPTY;
  return {
    ...query,
    completed: new Set(data.completed_ids),
    favorites: new Set(data.favorite_ids),
  };
};

type Field = 'completed_ids' | 'favorite_ids';

/**
 * Оптимистичное переключение: кэш progress меняется сразу, при ошибке откатывается,
 * в конце всегда сверяемся с сервером. Эндпоинты идемпотентны, двойной клик безопасен.
 */
const useToggle = (field: Field, apply: (id: string, on: boolean) => Promise<unknown>, extraInvalidate: readonly (readonly unknown[])[]) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => apply(id, on),
    onMutate: async ({ id, on }) => {
      await qc.cancelQueries({ queryKey: keys.progress });
      const prev = qc.getQueryData<MyProgress>(keys.progress);
      qc.setQueryData<MyProgress>(keys.progress, (old) => {
        const base = old ?? EMPTY;
        const rest = base[field].filter((x) => x !== id);
        return { ...base, [field]: on ? [...rest, id] : rest };
      });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.progress, ctx.prev);
    },
    onSettled: () => {
      // Не дёргаем progress, пока идёт другая мутация того же вида (двойной клик): иначе промежуточный ответ перетрёт оптимистичное состояние.
      if (qc.isMutating({ mutationKey: [field] }) <= 1) qc.invalidateQueries({ queryKey: keys.progress });
      extraInvalidate.forEach((k) => qc.invalidateQueries({ queryKey: k }));
    },
    mutationKey: [field],
  });
};

export const useToggleCompleted = () =>
  useToggle(
    'completed_ids',
    (id, on) => (on ? questionCompletionService.markQuestionComplete(id) : questionCompletionService.unmarkQuestionComplete(id)),
    // списки вопросов: фильтр «выполнено» и блок «Следующий вопрос» зависят от прогресса
    [keys.stats, ['questions', 'list']],
  );

export const useToggleFavorite = () =>
  useToggle(
    'favorite_ids',
    (id, on) => (on ? favoriteService.addToFavorites(id) : favoriteService.removeFromFavorites(id)),
    [['favorites']],
  );

/** Сводка прохождения (всего/пройдено, по сложности). */
export const useCompletionStats = () => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: keys.stats,
    enabled: isAuthenticated,
    queryFn: () => questionCompletionService.getCompletionStats(),
  });
};
