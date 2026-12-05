import { useCallback, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/auth-context';
import api, { API_BASE_URL } from '../services/api';
import { keys } from './keys';

/**
 * Прогресс глав System Design симулятора.
 *
 * Глава (src/sdLab/ui, LabProvider) держит состояние в localStorage под ключом `sd-lab-chN` и читает его один раз
 * при монтировании. Поэтому для вошедшего пользователя достаточно: до монтирования главы положить туда состояние
 * с сервера (`ready`), а сохранения главы (`onSave`) отправлять на сервер. Гость работает только через localStorage.
 * Формат тот же, что у прежней iframe-версии (`{v: 1, ...}`), плюс `done` — сколько шагов пройдено (целое, его читают каталог и GET /me/sd-progress).
 */
type SdState = Record<string, unknown>;
interface SdProgress {
  chapter: string;
  state: SdState | null;
  updated_at: string | null;
}

export const sdStorageKey = (chapter: string) => `sd-lab-${chapter}`;
/** Метка «локальное состояние новее сервера»: сохранение не дошло (закрыли вкладку, сеть). Значение — id пользователя. */
const dirtyKey = (chapter: string) => `sd-lab-dirty-${chapter}`;
/** Глава сохраняет состояние на каждый клик и движение ползунка; на сервер уходит не чаще раза в такой интервал. */
export const SD_SAVE_DEBOUNCE_MS = 1500;

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* приватный режим: прогресс останется только на сервере */
  }
};
const parse = (raw: string | null): SdState | null => {
  try {
    const v: unknown = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as SdState) : null;
  } catch {
    return null;
  }
};

const url = (chapter: string) => `/me/sd-progress/${chapter}`;

/**
 * Готовит localStorage главы и отдаёт `ready` (можно грузить iframe) и `onSave` (обработчик сохранений главы).
 * Сервер главнее localStorage, кроме случая, когда прошлое сохранение этого пользователя не дошло до сервера.
 */
export const useSdProgress = (chapter: string) => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const userId = isAuthenticated ? (user?.id ?? null) : null;

  const query = useQuery({
    queryKey: keys.sdProgress(chapter, userId),
    enabled: !!userId,
    // Каждое открытие главы читает сервер заново: состояние могло измениться на другом устройстве.
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async ({ signal }) => {
      const server = (await api.get<SdProgress>(url(chapter), { signal })).data;
      const local = parse(read(sdStorageKey(chapter)));
      if (local && read(dirtyKey(chapter)) === userId) {
        // прошлое сохранение не дошло: локальное новее, догоняем сервер
        await api.put(url(chapter), { state: local });
        write(dirtyKey(chapter), null);
      } else if (server.state) {
        write(sdStorageKey(chapter), JSON.stringify(server.state));
      } else if (local) {
        // на сервере пусто, а в браузере прогресс гостя: переносим его в аккаунт
        await api.put(url(chapter), { state: local });
      }
      return server;
    },
  });

  const pending = useRef<SdState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(
    (keepalive = false) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const state = pending.current;
      if (!state || !userId) return;
      pending.current = null;
      const done = () => {
        if (!pending.current) write(dirtyKey(chapter), null);
      };
      if (keepalive) {
        // страница закрывается: axios не переживёт выгрузку, fetch с keepalive — да
        void fetch(`${API_BASE_URL}${url(chapter)}`, {
          method: 'PUT',
          keepalive: true,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state }),
        })
          .then((r) => r.ok && done())
          .catch(() => {});
      } else {
        api.put(url(chapter), { state }).then(done, () => {});
      }
    },
    [chapter, userId],
  );

  const onSave = useCallback(
    (state: SdState) => {
      if (!userId) return;
      pending.current = state;
      write(dirtyKey(chapter), userId);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(), SD_SAVE_DEBOUNCE_MS);
    },
    [chapter, userId, flush],
  );

  useEffect(() => {
    const onHide = () => flush(true);
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      flush();
    };
  }, [flush]);

  // Ошибка сервера не мешает заниматься: глава откроется с тем, что есть в браузере.
  const ready = !isLoading && (!userId || query.isSuccess || query.isError);
  return { ready, onSave, synced: !!userId };
};
