import type { ActivityDay } from '../../types';
import type { CategoryStat } from './common';

/** Даты приходят строками YYYY-MM-DD (день по Москве); считаем их в UTC, чтобы не съезжал пояс. */
const parse = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (d: string, n: number) => {
  const date = parse(d);
  date.setUTCDate(date.getUTCDate() + n);
  return iso(date);
};
/** Понедельник = 0 … воскресенье = 6. */
export const weekday = (d: string) => (parse(d).getUTCDay() + 6) % 7;

export type HeatCell = ActivityDay | null;

/**
 * Колонки тепловой карты по неделям (пн–вс). Первая колонка добивается пустыми клетками
 * до понедельника, последняя — до воскресенья (будущие дни пустые).
 */
export const buildWeeks = (days: ActivityDay[]): HeatCell[][] => {
  if (days.length === 0) return [];
  const cells: HeatCell[] = [...Array<null>(weekday(days[0].date)).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: HeatCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
};

/** Уровень насыщенности клетки 0..4. С целью на день — от неё, без цели — по порогам 1/3/6/10. */
export const heatLevel = (count: number, goal: number | null): 0 | 1 | 2 | 3 | 4 => {
  if (count <= 0) return 0;
  if (goal) {
    const r = count / goal;
    return r >= 1 ? 4 : r >= 0.66 ? 3 : r >= 0.33 ? 2 : 1;
  }
  return count >= 10 ? 4 : count >= 6 ? 3 : count >= 3 ? 2 : 1;
};

export interface WeekTotal {
  /** Понедельник недели. */
  start: string;
  passed: number;
  partial: number;
  failed: number;
  total: number;
  activeDays: number;
}

/** Итоги по неделям (пн–вс), последние `count` недель, от старых к текущей. */
export const weeklyTotals = (days: ActivityDay[], count = 12): WeekTotal[] => {
  const byWeek = new Map<string, WeekTotal>();
  for (const d of days) {
    const start = addDays(d.date, -weekday(d.date));
    const w = byWeek.get(start) ?? { start, passed: 0, partial: 0, failed: 0, total: 0, activeDays: 0 };
    w.passed += d.passed;
    w.partial += d.partial;
    w.failed += d.failed;
    w.total += d.count;
    if (d.count > 0) w.activeDays += 1;
    byWeek.set(start, w);
  }
  return [...byWeek.values()].sort((a, b) => a.start.localeCompare(b.start)).slice(-count);
};

export interface PeriodSummary {
  /** Оценённых вопросов за последние 7 дней (включая сегодня). */
  week: number;
  /** За 7 дней до этого. */
  prevWeek: number;
  /** Разница в процентах; null, если на прошлой неделе было 0. */
  change: number | null;
  /** Активных дней из последних 30. */
  activeDays30: number;
  /** Оценённых вопросов за 30 дней. */
  month: number;
  /** Доля «Прошёл» среди оценок за 30 дней, %; null без оценок. */
  passRate30: number | null;
}

export const periodSummary = (days: ActivityDay[]): PeriodSummary => {
  const sum = (list: ActivityDay[]) => list.reduce((s, d) => s + d.count, 0);
  const last7 = days.slice(-7);
  const prev7 = days.slice(-14, -7);
  const last30 = days.slice(-30);
  const week = sum(last7);
  const prevWeek = sum(prev7);
  const graded = last30.reduce((s, d) => s + d.passed + d.partial + d.failed, 0);
  const passed = last30.reduce((s, d) => s + d.passed, 0);
  return {
    week,
    prevWeek,
    change: prevWeek > 0 ? Math.round(((week - prevWeek) / prevWeek) * 100) : null,
    activeDays30: last30.filter((d) => d.count > 0).length,
    month: sum(last30),
    passRate30: graded > 0 ? Math.round((passed / graded) * 100) : null,
  };
};

/** Подписи месяцев над колонками: месяц пишется над первой неделей, где он начинается. */
export const monthLabels = (weeks: HeatCell[][]): (string | null)[] => {
  const fmt = new Intl.DateTimeFormat('ru-RU', { month: 'short', timeZone: 'UTC' });
  let prev = -1;
  return weeks.map((week) => {
    const first = week.find((c): c is ActivityDay => c !== null);
    if (!first) return null;
    const month = parse(first.date).getUTCMonth();
    if (month === prev) return null;
    prev = month;
    return fmt.format(parse(first.date)).replace('.', '');
  });
};

// ---- темы ----

export type TopicSort = 'weak' | 'strong' | 'name';

export const categoryReadiness = (cat: CategoryStat) => cat.readiness ?? 0;
/** Тема начата, если по ней есть хоть одна оценка. */
export const topicTouched = (cat: CategoryStat) => cat.completed_count + (cat.partial_count ?? 0) + (cat.failed_count ?? 0) > 0;

export const sortCategories = (items: CategoryStat[], sort: TopicSort): CategoryStat[] => {
  const list = [...items];
  if (sort === 'name') return list.sort((a, b) => a.category_name.localeCompare(b.category_name, 'ru'));
  if (sort === 'strong') return list.sort((a, b) => categoryReadiness(b) - categoryReadiness(a) || a.category_name.localeCompare(b.category_name, 'ru'));
  // Слабые сначала: начатые темы с низкой готовностью, затем нетронутые
  return list.sort(
    (a, b) => Number(topicTouched(b)) - Number(topicTouched(a)) || categoryReadiness(a) - categoryReadiness(b) || a.category_name.localeCompare(b.category_name, 'ru'),
  );
};

