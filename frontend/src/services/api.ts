import axios, { AxiosError, isAxiosError } from 'axios';
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import Cookies from 'js-cookie';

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
  private failedQueue: Array<{ resolve: (token: string) => void; reject: (e: unknown) => void }> = [];

  constructor() {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      withCredentials: true,
      timeout: 15_000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add auth token
    this.client.interceptors.request.use(
      (config) => {
        const token = Cookies.get('access_token');
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor to handle token refresh
    this.client.interceptors.response.use(
      (response) => {
        return response;
      },
      async (error: AxiosError) => {
        const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

        // Если ошибка 401 и это не запрос на refresh
        if (error.response?.status === 401 &&
            !NO_REFRESH_PATHS.has(requestPath(originalRequest?.url)) &&
            !originalRequest?._retry) {
          
          // Если уже обновляем токен, ставим запрос в очередь
          if (this.isRefreshing) {
            return new Promise((resolve, reject) => {
              this.failedQueue.push({ 
                resolve: (token: string) => {
                  originalRequest.headers.Authorization = `Bearer ${token}`;
                  resolve(this.client(originalRequest));
                }, 
                reject 
              });
            });
          }

          // Помечаем запрос как повторяемый
          originalRequest._retry = true;
          this.isRefreshing = true;

          try {
            const response = await axios.post(
              `${API_BASE_URL}/auth/refresh`,
              {},
              { 
                withCredentials: true,
                timeout: 15_000,
                headers: {
                  'Content-Type': 'application/json',
                }
              }
            );

            // Получаем новый токен
            let newToken: string;
            if (typeof response.data === 'string') {
              newToken = response.data;
            } else if (response.data?.access_token) {
              newToken = response.data.access_token;
            } else {
              throw new Error('Invalid refresh response format');
            }

            // Сохраняем новый токен
            Cookies.set('access_token', newToken);

            // Обновляем заголовок для текущего запроса
            originalRequest.headers.Authorization = `Bearer ${newToken}`;

            // Обрабатываем очередь запросов
            this.failedQueue.forEach(({ resolve }) => resolve(newToken));
            this.failedQueue = [];

            // Повторяем оригинальный запрос
            return this.client(originalRequest);
          } catch (refreshError: unknown) {
            console.error(
              '[API] Token refresh failed:',
              refreshError instanceof Error ? refreshError.message : refreshError
            );
            
            // Очищаем очередь с ошибкой
            this.failedQueue.forEach(({ reject }) => reject(error));
            this.failedQueue = [];
            
            // Очищаем токены
            Cookies.remove('access_token');
            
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

        return Promise.reject(error);
      }
    );
  }

  public getInstance(): AxiosInstance {
    return this.client;
  }
}

export const apiClient = new ApiClient();
export default apiClient.getInstance();
