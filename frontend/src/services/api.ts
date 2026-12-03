import axios, { AxiosError, isAxiosError } from 'axios';
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8888/api/v1';

// Эти эндпоинты не должны запускать refresh: 401 здесь — штатный ответ («неверный пароль» и т.п.).
// /auth/me намеренно НЕ в списке: на нём refresh нужен при истёкшем access-токене.
const NO_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/refresh',
  '/auth/logout',
]);

const requestPath = (url?: string): string => {
  if (!url) return '';
  const withoutQuery = url.split('?')[0];
  return withoutQuery.startsWith(API_BASE_URL) ? withoutQuery.slice(API_BASE_URL.length) : withoutQuery;
};

type SessionExpiredHandler = () => void;
let sessionExpiredHandler: SessionExpiredHandler | null = null;

/** AuthProvider регистрирует колбэк: вызывается, когда refresh отклонён сервером (сессия действительно истекла). */
export const onSessionExpired = (handler: SessionExpiredHandler | null): void => {
  sessionExpiredHandler = handler;
};

class ApiClient {
  private client: AxiosInstance;
  private isRefreshing = false;
  private failedQueue: Array<{ resolve: () => void; reject: (e: unknown) => void }> = [];

  constructor() {
    // Токены живут только в httpOnly-куках (их ставит бэкенд), JS их не видит и не трогает.
    // withCredentials отправляет куки, CookieAuthMiddleware на бэкенде превращает access_token
    // в заголовок Authorization.
    this.client = axios.create({
      baseURL: API_BASE_URL,
      withCredentials: true,
      timeout: 15_000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

        if (
          !originalRequest ||
          error.response?.status !== 401 ||
          NO_REFRESH_PATHS.has(requestPath(originalRequest.url)) ||
          originalRequest._retry
        ) {
          return Promise.reject(error);
        }

        // Refresh уже идёт: ждём его и повторяем запрос с обновлённой кукой.
        if (this.isRefreshing) {
          return new Promise((resolve, reject) => {
            this.failedQueue.push({
              resolve: () => resolve(this.client(originalRequest)),
              reject,
            });
          });
        }

        originalRequest._retry = true;
        this.isRefreshing = true;

        try {
          // Бэкенд читает refresh_token из куки и ставит новую куку access_token в ответе.
          await axios.post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true, timeout: 15_000 });

          this.failedQueue.forEach(({ resolve }) => resolve());
          this.failedQueue = [];

          return this.client(originalRequest);
        } catch (refreshError: unknown) {
          console.error(
            '[API] Token refresh failed:',
            refreshError instanceof Error ? refreshError.message : refreshError
          );

          this.failedQueue.forEach(({ reject }) => reject(error));
          this.failedQueue = [];

          // Сессия истекла, только если сервер отверг refresh; сетевой сбой не должен разлогинивать
          if (isAxiosError(refreshError) && refreshError.response?.status === 401) {
            sessionExpiredHandler?.();
          }

          // Отклоняем исходной ошибкой (с detail бэкенда), а не ошибкой refresh
          return Promise.reject(error);
        } finally {
          this.isRefreshing = false;
        }
      }
    );
  }

  public getInstance(): AxiosInstance {
    return this.client;
  }
}

export const apiClient = new ApiClient();
export default apiClient.getInstance();
