import { describe, expect, it } from 'vitest';
import { duration, plural, progressText } from './format';

describe('jobs admin format', () => {
  it('formats durations', () => {
    expect(duration(12.4)).toBe('12 с');
    expect(duration(643)).toBe('10 мин 43 с');
    expect(duration(3 * 3600 + 5 * 60)).toBe('3 ч 05 мин');
  });

  it('picks russian plural forms', () => {
    const forms: [string, string, string] = ['ошибка', 'ошибки', 'ошибок'];
    expect([1, 3, 5, 11, 21, 54].map((n) => plural(n, forms))).toEqual([
      'ошибка',
      'ошибки',
      'ошибок',
      'ошибок',
      'ошибка',
      'ошибки',
    ]);
  });

  it('describes progress by phase', () => {
    const p = {
      phase: 'fetching' as const,
      total: 267,
      done: 120,
      ok: 100,
      empty: 5,
      failed: 1,
      last: null,
      seconds: 60,
    };
    expect(progressText(p)).toBe('опрошено 120 из 267 · ok 100 · пусто 5 · ошибка 1');
    expect(progressText({ ...p, phase: 'saving', done: 267 })).toMatch(
      /^все 267 опрошены .* отбор и запись в базу$/,
    );
  });
});
