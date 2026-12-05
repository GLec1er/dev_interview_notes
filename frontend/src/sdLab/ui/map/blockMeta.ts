/** Цвета и подписи блоков без React: категории, фирменный цвет технологии. */
import { LOGOS } from '../../logos';
import type { ThemeMode } from '../../../theme/tokens';
import type { UiBlock } from '../labTypes';

export const CAT: Record<string, string> = {
  edge: 'Вход',
  svc: 'Сервис',
  db: 'Хранилище',
  cache: 'В памяти',
  async: 'Асинхронно',
};

/** Цвета категорий: на тёмной теме светлее, чтобы читались на тёмной карточке. */
const CAT_COLORS: Record<ThemeMode, Record<string, string>> = {
  light: { edge: '#1f7f74', svc: '#3b62b5', db: '#a8660f', cache: '#b54961', async: '#715394' },
  dark: { edge: '#5fc9bb', svc: '#8fa8f0', db: '#eead61', cache: '#f1a2b4', async: '#b9a5d8' },
};

export const logoOf = (b: UiBlock) =>
  b.logo ? (LOGOS as Record<string, { color: string; d: string }>)[b.logo] : undefined;

/** Цвет полосы и подложки блока: фирменный цвет технологии, иначе цвет категории. */
export const blockColor = (b: UiBlock, mode: ThemeMode) => {
  const own = b.brand || logoOf(b)?.color;
  return own && own !== 'currentColor' ? own : CAT_COLORS[mode][b.cat] || CAT_COLORS[mode].svc;
};
