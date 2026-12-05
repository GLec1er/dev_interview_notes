import { useCallback } from 'react';
import { isAxiosError } from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../context/auth-context';
import api from '../services/api';
import { questionCompletionService } from '../services/questionCompletionService';
import { favoriteService } from '../services/favoriteService';
import { reactFavorite, reactMastery } from '../components/ui/bitReactions';
import { capLevel } from '../components/hints/ladder';
import type { MasteryLevel, MyProgress } from '../types';
import { keys } from './keys';

const EMPTY: MyProgress = { completed_ids: [], partial_ids: [], failed_ids: [], due_ids: [], favorite_ids: [] };

/** Один запрос вместо проверки каждого вопроса: идентификаторы пройденных и избранных. */
export const useProgress = () => {
  const { isAuthenticated } = useAuth();
  const query = useQuery({
    queryKey: keys.progress,
    enabled: isAuthenticated,
    queryFn: async ({ signal }) => (await api.get<MyProgress>('/me/progress', { signal })).data,
  });
  const data = query.data ?? EMPTY;
  const completed = new Set(data.completed_ids);
  const partial = new Set(data.partial_ids ?? []);
  const failed = new Set(data.failed_ids ?? []);
  const due = new Set(data.due_ids ?? []);
  return {
    ...query,
    completed,
    partial,
    failed,
    /** Пора повторить сегодня. */
    due,
    favorites: new Set(data.favorite_ids),
    /** Шаги-ссылки роадмапов, отмеченные пройденными. */
    doneLinks: new Set(data.done_links ?? []),
    /** Степень знания вопроса или null, если отметки нет. */
    levelOf: (id: string): MasteryLevel | null =>
      completed.has(id) ? 'passed' : partial.has(id) ? 'partial' : failed.has(id) ? 'failed' : null,
  };
};

const LEVEL_FIELD = { passed: 'completed_ids', partial: 'partial_ids', failed: 'failed_ids' } as const;

/** Кэш прогресса с вопросом на уровне ``level`` (null — без отметки). */
const withLevel = (data: MyProgress | undefined, id: string, level: MasteryLevel | null): MyProgress => {
  const base = { ...EMPTY, ...data };
  const next: MyProgress = { ...base };
  for (const [lvl, field] of Object.entries(LEVEL_FIELD) as [MasteryLevel, (typeof LEVEL_FIELD)[MasteryLevel]][]) {
    const rest = (base[field] ?? []).filter((x) => x !== id);
    next[field] = lvl === level ? [...rest, id] : rest;
  }
  // Любая новая оценка (или снятая отметка) убирает вопрос из «На сегодня»: следующий срок — в будущем.
  // Та же оценка до срока на сервере ничего не меняет, но такой вопрос и не был в due_ids.
  next.due_ids = (base.due_ids ?? []).filter((x) => x !== id);
  return next;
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
  // «Выполнено» — это уровень passed: он вытесняет «частично»/«не прошёл», снятие убирает отметку целиком
  if (field === 'completed_ids') return withLevel(data, id, on ? 'passed' : null);
  const base = data ?? EMPTY;
  const rest = base[field].filter((x) => x !== id);
  return { ...base, [field]: on ? [...rest, id] : rest };
};

/**
 * Оптимистичное переключение: кэш progress меняется синхронно в момент клика (быстрый двойной клик
 * видит уже обновлённое состояние и отправляет противоположное действие), при ошибке откатывается,
 * в конце всегда сверяемся с сервером. Эндпоинты идемпотентны, запросы одного вопроса идут по очереди.
 */
const useToggle = (
  field: Field,
  apply: (id: string, on: boolean) => Promise<unknown>,
  extraInvalidate: readonly (readonly unknown[])[],
  /** Реакция Бита на клик (фоновая: реплика страницы её перекрывает). */
  react: (on: boolean) => void,
) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationKey: [field],
    mutationFn: ({ id, on }: { id: string; on: boolean }) => enqueue(`${field}:${id}`, () => ignoreNotFound(apply(id, on))),
    onMutate: ({ on }) => {
      react(on);
      return qc.cancelQueries({ queryKey: keys.progress });
    },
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
    [keys.stats, ['questions', 'list'], keys.streak, ['history']],
    (on) => reactMastery(on ? 'passed' : null),
  );

/**
 * Степень знания: прошёл / частично / не прошёл / снять (null). Оптимистично, как переключатели выше;
 * очередь общая с «выполнено», чтобы запросы одного вопроса не обгоняли друг друга.
 */
export const useSetMastery = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ['completed_ids'],
    /** hints — сколько подсказок взято: с двумя «Прошёл» засчитывается как «Частично». */
    mutationFn: ({ id, level, hints = 0 }: { id: string; level: MasteryLevel | null; hints?: number }) =>
      enqueue(`completed_ids:${id}`, () => questionCompletionService.setMastery(id, level, hints)),
    onMutate: async ({ id, level: asked, hints = 0 }) => {
      const level = asked && capLevel(asked, hints);
      reactMastery(level);
      await qc.cancelQueries({ queryKey: keys.progress });
      qc.setQueryData<MyProgress>(keys.progress, (old) => withLevel(old, id, level));
    },
    onError: () => void qc.invalidateQueries({ queryKey: keys.progress }),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['completed_ids'] }) <= 1) void qc.invalidateQueries({ queryKey: keys.progress });
      for (const k of [keys.stats, ['questions', 'list'], keys.companies.all, keys.streak, ['history']]) void qc.invalidateQueries({ queryKey: k });
    },
  });
};

/** Ручная отметка шага-ссылки роадмапа (главы симулятора): оптимистично, со сверкой с сервером. */
export const useToggleLink = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ['done_links'],
    mutationFn: ({ link, done }: { link: string; done: boolean }) =>
      enqueue(`done_links:${link}`, () => api.put('/me/roadmap-links', { link, done })),
    onMutate: async ({ link, done }) => {
      await qc.cancelQueries({ queryKey: keys.progress });
      qc.setQueryData<MyProgress>(keys.progress, (old) => {
        const base = { ...EMPTY, ...old };
        const rest = (base.done_links ?? []).filter((x) => x !== link);
        return { ...base, done_links: done ? [...rest, link] : rest };
      });
    },
    onError: () => void qc.invalidateQueries({ queryKey: keys.progress }),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['done_links'] }) <= 1) void qc.invalidateQueries({ queryKey: keys.progress });
    },
  });
};

export const useToggleFavorite = () =>
  useToggle(
    'favorite_ids',
    (id, on) => (on ? favoriteService.addToFavorites(id) : favoriteService.removeFromFavorites(id)),
    [['favorites']],
    reactFavorite,
  );

/** Сводка прохождения (всего/пройдено, по сложности), готовность и число вопросов «На сегодня». */
export const useCompletionStats = () => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: keys.stats,
    enabled: isAuthenticated,
    queryFn: () => questionCompletionService.getCompletionStats(),
  });
};

/** Прогресс по разделам: прошёл / частично / не прошёл из общего числа вопросов раздела. */
export const useCategoryStats = () => {
  const { isAuthenticated } = useAuth();
  return useQuery({
    queryKey: [...keys.stats, 'by-category'],
    enabled: isAuthenticated,
    queryFn: async () => (await questionCompletionService.getCompletionStatsByCategory()).items,
  });
};
