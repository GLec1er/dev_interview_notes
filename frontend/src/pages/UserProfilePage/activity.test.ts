import { describe, expect, it } from 'vitest';
import type { ActivityDay } from '../../types';
import type { CategoryStat } from './common';
import { buildWeeks, heatLevel, monthLabels, periodSummary, sortCategories, weekday, weeklyTotals } from './activity';

const day = (date: string, count = 0, passed = count, partial = 0, failed = 0): ActivityDay => ({ date, count, passed, partial, failed });
const range = (from: string, n: number, f: (i: number) => number = () => 0) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return day(d.toISOString().slice(0, 10), f(i));
  });

describe('activity analytics', () => {
  it('weekday is Monday-based', () => {
    expect(weekday('2026-12-07')).toBe(0); // понедельник
    expect(weekday('2026-12-13')).toBe(6); // воскресенье
  });

  it('pads weeks to Monday..Sunday', () => {
    const weeks = buildWeeks(range('2026-12-03', 6)); // чт..вт
    expect(weeks).toHaveLength(2);
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null]);
    expect(weeks[0][3]?.date).toBe('2026-12-03');
    expect(weeks[1][1]?.date).toBe('2026-12-08');
    expect(weeks[1].slice(2)).toEqual([null, null, null, null, null]);
    expect(buildWeeks([])).toEqual([]);
  });

  it('heat level uses the goal when set, thresholds otherwise', () => {
    expect([0, 1, 3, 6, 10].map((n) => heatLevel(n, null))).toEqual([0, 1, 2, 3, 4]);
    expect([0, 1, 2, 4, 6].map((n) => heatLevel(n, 6))).toEqual([0, 1, 2, 3, 4]);
  });

  it('sums by week and keeps the last N', () => {
    const days = [day('2026-11-30', 2, 1, 1, 0), day('2026-12-02', 3, 1, 1, 1), day('2026-12-07', 1)];
    const w = weeklyTotals(days, 12);
    expect(w.map((x) => [x.start, x.total, x.passed, x.partial, x.failed, x.activeDays])).toEqual([
      ['2026-11-30', 5, 2, 2, 1, 2],
      ['2026-12-07', 1, 1, 0, 0, 1],
    ]);
    expect(weeklyTotals(days, 1).map((x) => x.start)).toEqual(['2026-12-07']);
  });

  it('compares the last 7 days with the previous 7', () => {
    const days = range('2026-11-01', 30, (i) => (i >= 23 ? 2 : i >= 16 ? 1 : 0));
    const s = periodSummary(days);
    expect([s.week, s.prevWeek, s.change, s.activeDays30, s.month, s.passRate30]).toEqual([14, 7, 100, 14, 21, 100]);
    expect(periodSummary(range('2026-11-01', 14)).change).toBeNull();
    expect(periodSummary(range('2026-11-01', 14)).passRate30).toBeNull();
  });

  it('labels a month once, over its first week', () => {
    const labels = monthLabels(buildWeeks(range('2026-11-23', 21)));
    expect(labels[0]).toMatch(/нояб/);
    expect(labels[1]).toBeNull(); // неделя с 30 ноября ещё ноябрьская
    expect(labels[2]).toMatch(/дек/);
  });
});

describe('topic sorting', () => {
  const cat = (name: string, readiness: number, completed = 0, failed = 0): CategoryStat => ({
    category_id: name, category_name: name, completed_count: completed, failed_count: failed, partial_count: 0,
    total_count: 10, percentage: 0, readiness,
  });
  const items = [cat('Б', 0), cat('А', 60, 6), cat('В', 10, 0, 2)];

  it('weak first: started topics by readiness, untouched last', () => {
    expect(sortCategories(items, 'weak').map((c) => c.category_name)).toEqual(['В', 'А', 'Б']);
  });
  it('strong and by name', () => {
    expect(sortCategories(items, 'strong').map((c) => c.category_name)).toEqual(['А', 'В', 'Б']);
    expect(sortCategories(items, 'name').map((c) => c.category_name)).toEqual(['А', 'Б', 'В']);
  });
});
