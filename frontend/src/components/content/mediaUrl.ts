import { API_BASE_URL } from '../../services/api';

/**
 * Адрес картинки из блока контента. Картинки из content/images/ приходят как `media/<путь>`
 * и отдаются API: `${API_BASE_URL}/media/<путь>`. Абсолютные адреса и data: оставляем как есть.
 */
export const resolveMediaUrl = (url: string | undefined): string | undefined => {
  if (!url) return undefined;
  if (/^(https?:|data:|blob:|\/)/i.test(url)) return url;
  return `${API_BASE_URL.replace(/\/$/, '')}/${url.replace(/^\.?\//, '')}`;
};
