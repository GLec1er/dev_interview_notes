import { useCallback } from 'react';
import { isAxiosError } from 'axios';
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

// Запросы одного вопроса идут строго по очереди: параллельные POST/DELETE на сервере могут обогнать друг друга.
const queues = new Map<string, Promise<unknown>>();
const enqueue = <T,>(key: string, job: () => Promise<T>): Promise<T> => {
  const run = (queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(job);
  queues.set(key, run);
  void run.catch(() => undefined).then(() => {
    if (queues.get(key) === run) queues.delete(key);
  });
  return run;
};

/** Снятие отметки у уже снятого — не ошибка (DELETE отвечает 404): итоговое состояние то же. */
const ignoreNotFound = async (job: Promise<unknown>) => {
  try {
    await job;
  } catch (err) {
    if (!(isAxiosError(err) && err.response?.status === 404)) throw err;
  }
};

const withField = (data: MyProgress | undefined, field: Field, id: string, on: boolean): MyProgress => {
  const base = data ?? EMPTY;
  const rest = base[field].filter((x) => x !== id);
  return { ...base, [field]: on ? [...rest, id] : rest };
};

/**
 * Оптимистичное переключение: кэш progress меняется синхронно в момент клика (быстрый двойной клик
 * видит уже обновлённое состояние и отправляет противоположное действие), при ошибке откатывается,
 * в конце всегда сверяемся с сервером. Эндпоинты идемпотентны, запросы одного вопроса идут по очереди.
 */
const useToggle = (field: Field, apply: (id: string, on: boolean) => Promise<unknown>, extraInvalidate: readonly (readonly unknown[])[]) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationKey: [field],
    mutationFn: ({ id, on }: { id: string; on: boolean }) => enqueue(`${field}:${id}`, () => ignoreNotFound(apply(id, on))),
    onMutate: () => qc.cancelQueries({ queryKey: keys.progress }),
    onError: () => {
      // Откат до серверного состояния (а не к снимку: за время запроса могли пройти другие клики)
      void qc.invalidateQueries({ queryKey: keys.progress });
    },
    onSettled: () => {
      // Не сверяемся, пока идёт другая мутация того же вида: промежуточный ответ перетёр бы оптимистичное состояние.
      if (qc.isMutating({ mutationKey: [field] }) <= 1) void qc.invalidateQueries({ queryKey: keys.progress });
      extraInvalidate.forEach((k) => void qc.invalidateQueries({ queryKey: k }));
    },
  });

  const { mutate: run } = mutation;
  const mutate = useCallback(
    (vars: { id: string; on: boolean }, options?: Parameters<typeof run>[1]) => {
      const cached = qc.getQueryData<MyProgress>(keys.progress);
      // Состояние берём из кэша в момент клика, а не из рендера: второй быстрый клик переключает обратно.
      const on = cached ? !cached[field].includes(vars.id) : vars.on;
      qc.setQueryData<MyProgress>(keys.progress, (old) => withField(old, field, vars.id, on));
      run({ id: vars.id, on }, options);
    },
    [qc, field, run],
  );

  return { ...mutation, mutate };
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
