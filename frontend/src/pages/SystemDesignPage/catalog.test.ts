import { describe, expect, it } from 'vitest';
import { SD_CHAPTERS } from './chapters';
import {
  EMPTY_FILTERS,
  continueChapter,
  filterChapters,
  filtersFromParams,
  filtersToParams,
  matchesQuery,
  statusOf,
  techCounts,
} from './catalog';
import type { SdChapterProgress, SdFilters } from './catalog';

const ch = (dir: string) => SD_CHAPTERS.find((c) => c.dir === dir)!;
const dirs = (f: Partial<SdFilters>, progress = new Map<string, SdChapterProgress>()) =>
  filterChapters(SD_CHAPTERS, { ...EMPTY_FILTERS, ...f }, progress).map((c) => c.dir);

describe('catalog', () => {
  it('поиск: название, сокращение, технология и номер главы; все слова, без учёта регистра и ё', () => {
    expect(matchesQuery(ch('ch7'), 'hotel')).toBe(true);
    expect(matchesQuery(ch('ch7'), 'HOTEL redis')).toBe(true);
    expect(matchesQuery(ch('ch7'), 'hotel kafka')).toBe(false);
    expect(matchesQuery(ch('ch7'), 'глава 7')).toBe(true);
    expect(matchesQuery(ch('ch7'), 'идемпотентность')).toBe(true);
    expect(matchesQuery(ch('ch7'), '   ')).toBe(true);
    expect(dirs({ q: 'zookeeper' })).toEqual(['ch4', 'ch12']);
  });

  it('фильтры направления, технологии и прогресса складываются', () => {
    expect(dirs({ track: 'de' })).toEqual(['ch14', 'ch15', 'ch16']);
    expect(dirs({ track: 'de', tech: 'Flink' })).toEqual(['ch15']);
    const progress = new Map<string, SdChapterProgress>([
      ['ch1', { step: 5, done: 6 }],
      ['ch7', { step: 2, done: 2 }],
    ]);
    expect(dirs({ status: 'done' }, progress)).toEqual(['ch1']);
    expect(dirs({ status: 'started' }, progress)).toEqual(['ch1', 'ch7']);
    expect(dirs({ status: 'new' }, progress)).not.toContain('ch7');
    expect(statusOf(undefined)).toBe('new');
    expect(statusOf({ step: 5, done: 5 })).toBe('started');
  });

  it('сортировка: по названию и «сначала начатые» (свежие сверху)', () => {
    const byName = dirs({ sort: 'name' }).map((d) => ch(d).title);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b, 'ru')));
    const progress = new Map<string, SdChapterProgress>([
      ['ch3', { step: 1, done: 1, updatedAt: '2026-12-01T00:00:00Z' }],
      ['ch9', { step: 1, done: 1, updatedAt: '2026-12-04T00:00:00Z' }],
    ]);
    expect(dirs({ sort: 'recent' }, progress).slice(0, 3)).toEqual(['ch9', 'ch3', 'ch1']);
    expect(continueChapter(SD_CHAPTERS, progress)?.dir).toBe('ch9');
    expect(continueChapter(SD_CHAPTERS, new Map())).toBeUndefined();
  });

  it('технологии считаются по главам, частые первыми', () => {
    const counts = techCounts(SD_CHAPTERS);
    expect(counts[0]).toEqual({
      tech: 'Kafka',
      n: SD_CHAPTERS.filter((c) => c.tech.includes('Kafka')).length,
    });
    expect(counts.every((t, i) => !i || counts[i - 1].n >= t.n)).toBe(true);
  });

  it('фильтры переживают адрес страницы, мусор в параметрах отбрасывается', () => {
    const f: SdFilters = {
      q: 'kafka',
      track: 'ai',
      tech: 'Redis',
      status: 'started',
      sort: 'recent',
    };
    expect(filtersFromParams(filtersToParams(f))).toEqual(f);
    expect(filtersToParams(EMPTY_FILTERS).toString()).toBe('');
    expect(filtersFromParams(new URLSearchParams('sort=evil&status=x'))).toEqual(EMPTY_FILTERS);
  });
});
