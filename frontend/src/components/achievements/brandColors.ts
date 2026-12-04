import { useEffect, useState } from 'react';
import { bundledLogoUrl } from '../../pages/CompaniesPage/logoAssets';

/**
 * Фирменные цвета компании для пропуска: берутся из её логотипа. Основной цвет красит шапку,
 * второй (если у логотипа он есть, как жёлтый у Workday) — акцентную полосу и плашку грейда.
 */

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export interface BrandColors {
  primary: Hsl;
  secondary: Hsl | null;
}

export interface BrandPalette {
  /** Градиент шапки пропуска. */
  header: string;
  /** Полоса под шапкой и плашка грейда. */
  accent: string;
  /** Текст на плашке грейда. */
  onAccent: string;
  /** Свечение вокруг полученного пропуска. */
  glow: string;
}

const rgbToHsl = (r: number, g: number, b: number): Hsl => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s, l };
};

const BUCKETS = 36;

/**
 * Два главных цвета по пикселям логотипа (RGBA). Белый фон, чёрный текст и серые тени
 * не считаются. Почти бесцветный логотип (чёрно-белый) — null: такой пропуск будет графитовым.
 */
export const pickBrandColors = (data: Uint8ClampedArray | number[]): BrandColors | null => {
  const buckets = Array.from({ length: BUCKETS }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let opaque = 0;
  let colorful = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    opaque += 1;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const { h, s, l } = rgbToHsl(r, g, b);
    if (s < 0.28 || l < 0.12 || l > 0.9) continue;
    colorful += 1;
    const w = s * (1 - Math.abs(l - 0.5));
    const bucket = buckets[Math.floor(h / (360 / BUCKETS)) % BUCKETS];
    bucket.w += w;
    bucket.r += r * w;
    bucket.g += g * w;
    bucket.b += b * w;
  }
  if (opaque === 0 || colorful / opaque < 0.03) return null;

  // Соседние корзины склеиваем: один цвет логотипа часто попадает на границу двух
  const windowAt = (i: number) => [i - 1, i, i + 1].map((j) => buckets[(j + BUCKETS) % BUCKETS]);
  const weightAt = (i: number) => windowAt(i).reduce((sum, x) => sum + x.w, 0);
  const colorAt = (i: number): Hsl => {
    const win = windowAt(i);
    const w = win.reduce((sum, x) => sum + x.w, 0);
    return rgbToHsl(win.reduce((s, x) => s + x.r, 0) / w, win.reduce((s, x) => s + x.g, 0) / w, win.reduce((s, x) => s + x.b, 0) / w);
  };
  const order = buckets.map((_, i) => i).sort((a, b) => weightAt(b) - weightAt(a));
  const top = order[0];
  const topWeight = weightAt(top);
  if (topWeight === 0) return null;
  const distance = (a: number, b: number) => Math.min(Math.abs(a - b), BUCKETS - Math.abs(a - b));
  const second = order.find((i) => distance(i, top) >= 5 && weightAt(i) >= topWeight * 0.15);
  return { primary: colorAt(top), secondary: second === undefined ? null : colorAt(second) };
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const hsl = (h: number, s: number, l: number) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

const GRAPHITE: BrandPalette = {
  header: 'linear-gradient(135deg, #18181b, #3f3f46)',
  accent: '#d4d4d8',
  onAccent: '#18181b',
  glow: 'rgba(212,212,216,.16)',
};

/** Палитра пропуска: насыщенность приглушена, чтобы фирменный цвет выглядел благородно, а не кислотно. */
export const brandPalette = (colors: BrandColors | null): BrandPalette => {
  if (!colors) return GRAPHITE;
  const { h, s } = colors.primary;
  const sat = clamp(s, 0.35, 0.72);
  const accent = colors.secondary ?? { h: colors.primary.h, s: colors.primary.s, l: 0.7 };
  const accentL = clamp(accent.l, 0.5, 0.72);
  return {
    header: `linear-gradient(135deg, ${hsl(h, sat, 0.2)}, ${hsl(h, sat, 0.34)} 55%, ${hsl(h + 8, sat * 0.95, 0.46)})`,
    accent: hsl(accent.h, clamp(accent.s, 0.45, 0.85), accentL),
    onAccent: accentL > 0.6 ? '#18181b' : '#ffffff',
    glow: `hsla(${Math.round(h)} 85% 60% / .22)`,
  };
};

const cache = new Map<string, BrandColors | null>();

const readLogo = (url: string) =>
  new Promise<BrandColors | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        resolve(pickBrandColors(ctx.getImageData(0, 0, size, size).data));
      } catch {
        // Чужой логотип без CORS «пачкает» canvas — цвета не прочитать
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });

/** Палитра пропуска по логотипу компании. Пока логотип читается — графитовая. */
export const useBrandPalette = (slug: string, logoUrl?: string | null): BrandPalette => {
  const url = bundledLogoUrl(slug) ?? logoUrl ?? null;
  const key = url ?? '';
  const [colors, setColors] = useState<{ key: string; value: BrandColors | null } | null>(() =>
    cache.has(key) ? { key, value: cache.get(key) ?? null } : null,
  );

  useEffect(() => {
    if (!url || cache.has(url)) return;
    let alive = true;
    void readLogo(url).then((value) => {
      cache.set(url, value);
      if (alive) setColors({ key: url, value });
    });
    return () => {
      alive = false;
    };
  }, [url]);

  const value = colors?.key === key ? colors.value : (cache.get(key) ?? null);
  return brandPalette(value);
};
