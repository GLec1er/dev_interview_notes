import { API_BASE_URL } from '../services/api';

/**
 * Адрес фото для <img>. Загруженное фото сервер отдаёт по пути `/api/v1/users/<id>/avatar?v=…`:
 * на проде фронт и API на одном домене, а в разработке API на другом порту, поэтому путь
 * дополняется origin'ом API. Внешние ссылки (старое поле «ссылка на аватар») возвращаются как есть.
 */
export const avatarSrc = (url: string | null | undefined): string | undefined => {
  if (!url) return undefined;
  if (!url.startsWith('/')) return url;
  try {
    return new URL(url, API_BASE_URL).toString();
  } catch {
    return url;
  }
};

/** Сторона квадратного аватара после ужатия. 320px хватает на ретину при показе до 160px. */
export const AVATAR_SIZE = 320;
/** Исходник больше этого не читаем: телефонные фото по 10–20 МБ подвешивают вкладку. */
export const AVATAR_SOURCE_MAX_BYTES = 15 * 1024 * 1024;

const loadImage = (file: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать картинку'));
    };
    img.src = url;
  });

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Обрезает фото по центру до квадрата и ужимает до 320×320 WebP (или JPEG, если браузер
 * не умеет WebP). Обычно получается 15–40 КБ, поэтому на сервере нет обработки картинок.
 */
export const resizeAvatar = async (file: File): Promise<Blob> => {
  if (!file.type.startsWith('image/')) throw new Error('Выберите картинку: JPEG, PNG, WebP или HEIC');
  if (file.size > AVATAR_SOURCE_MAX_BYTES) throw new Error('Файл больше 15 МБ. Выберите фото поменьше');
  const img = await loadImage(file);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  if (!side) throw new Error('Не удалось прочитать картинку');
  const canvas = document.createElement('canvas');
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Браузер не смог обработать картинку');
  ctx.imageSmoothingQuality = 'high';
  // JPEG без прозрачности: подложка вместо чёрного фона у PNG с альфой
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  const webp = await toBlob(canvas, 'image/webp', 0.85);
  // Safari до 17 вместо WebP молча отдаёт PNG — тогда JPEG компактнее
  if (webp && webp.type === 'image/webp') return webp;
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.88);
  if (!jpeg) throw new Error('Браузер не смог сжать картинку');
  return jpeg;
};
