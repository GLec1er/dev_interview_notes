import { describe, expect, it } from 'vitest';
import { brandPalette, pickBrandColors } from './brandColors';

/** Логотип как набор пикселей: [r, g, b, сколько раз]. */
const pixels = (...parts: [number, number, number, number][]) =>
  parts.flatMap(([r, g, b, n]) => Array.from({ length: n }, () => [r, g, b, 255]).flat());

describe('фирменные цвета пропуска', () => {
  it('основной цвет — самый заметный, белый фон не считается', () => {
    const colors = pickBrandColors(pixels([255, 255, 255, 600], [99, 91, 255, 300]));
    expect(colors?.primary.h).toBeGreaterThan(240);
    expect(colors?.primary.h).toBeLessThan(250);
    expect(colors?.secondary).toBeNull();
  });

  it('у двухцветного логотипа есть второй, акцентный цвет', () => {
    const colors = pickBrandColors(pixels([255, 255, 255, 400], [0, 82, 204, 300], [255, 170, 0, 120]));
    expect(colors?.primary.h).toBeGreaterThan(200);
    expect(colors?.secondary?.h).toBeGreaterThan(30);
    expect(colors?.secondary?.h).toBeLessThan(50);
  });

  it('чёрно-белый логотип даёт графитовый пропуск', () => {
    const colors = pickBrandColors(pixels([255, 255, 255, 500], [20, 20, 20, 300], [128, 128, 128, 50]));
    expect(colors).toBeNull();
    expect(brandPalette(colors).header).toContain('#18181b');
  });

  it('шапка в оттенке бренда, но приглушённая', () => {
    const palette = brandPalette({ primary: { h: 280, s: 1, l: 0.5 }, secondary: null });
    expect(palette.header).toContain('hsl(280 72% 20%)');
  });
});
