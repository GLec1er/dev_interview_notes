import type { RoadmapQuestionItem } from '../../services/roadmapService';
import { normalizeDifficulty } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';

/**
 * Значки (ачивки). Считаются на клиенте из прогресса: «Прошёл» по вопросу — это и есть выполнение.
 * Ничего не хранится на сервере, поэтому снятая отметка снимает и значок.
 */

/** Уровень значка: веха (первый шаг, экватор) и три ранга роадмапа. */
export type BadgeTier = 'milestone' | 'bronze' | 'silver' | 'gold';

export interface Badge {
  id: string;
  title: string;
  description: string;
  tier: BadgeTier;
  /** Короткая надпись на медали: «Py», «SQL», «50%». */
  glyph: string;
  /** Группа на витрине: название роадмапа или «Общие». */
  group: string;
  progress: number;
  target: number;
  unlocked: boolean;
  roadmapSlug?: string;
}

export const TIER_LABEL: Record<BadgeTier, string> = {
  milestone: 'Веха',
  bronze: 'Бронза',
  silver: 'Серебро',
  gold: 'Золото',
};

/** Ранги роадмапа: все лёгкие → все лёгкие и средние → весь роадмап. */
const RANKS: Record<string, [string, string, string]> = {
  python: ['Питонист', 'Суперпитонист', 'Гиперпитонист'],
  sql: ['Джойнер', 'Суперджойнер', 'Гиперджойнер'],
  algorithms: ['Алгоритмист', 'Супералгоритмист', 'Гипералгоритмист'],
};

const GLYPHS: Record<string, string> = { python: 'Py', sql: 'SQL', algorithms: 'O(n)' };

export const roadmapGlyph = (slug: string, title: string) => GLYPHS[slug] ?? (title.trim().charAt(0).toUpperCase() || '?');

export const roadmapRanks = (slug: string, title: string): [string, string, string] =>
  RANKS[slug] ?? [`Знаток · ${title}`, `Профи · ${title}`, `Гуру · ${title}`];

const RANK_TIERS = ['bronze', 'silver', 'gold'] as const;
/** Какие сложности нужно закрыть целиком для ранга. */
const RANK_SCOPE: Record<(typeof RANK_TIERS)[number], Difficulty[]> = {
  bronze: ['easy'],
  silver: ['easy', 'medium'],
  gold: ['easy', 'medium', 'hard'],
};
const RANK_HINT: Record<(typeof RANK_TIERS)[number], string> = {
  bronze: 'Закройте все лёгкие вопросы роадмапа',
  silver: 'Закройте все лёгкие и средние вопросы',
  gold: 'Пройдите роадмап целиком, включая сложные',
};

interface RoadmapLike {
  slug: string;
  title: string;
  items: RoadmapQuestionItem[];
}

interface StepLike {
  completed: number;
  total: number;
}

export const roadmapBadges = (roadmap: RoadmapLike, steps: StepLike[]): Badge[] => {
  const { slug, title, items } = roadmap;
  const done = items.filter((i) => i.is_completed).length;
  const total = items.length;
  const base = { group: title, roadmapSlug: slug };
  const badges: Badge[] = [];

  const first = steps.find((s) => s.total > 0);
  if (first) {
    badges.push({
      ...base,
      id: `rm:${slug}:first-step`,
      title: 'Первый шаг',
      description: 'Закройте первый шаг маршрута',
      tier: 'milestone',
      glyph: '1',
      progress: first.completed,
      target: first.total,
      unlocked: first.completed >= first.total,
    });
  }
  if (total >= 2) {
    const half = Math.ceil(total / 2);
    badges.push({
      ...base,
      id: `rm:${slug}:half`,
      title: 'Экватор',
      description: 'Пройдите половину роадмапа',
      tier: 'milestone',
      glyph: '50%',
      progress: Math.min(done, half),
      target: half,
      unlocked: done >= half,
    });
  }

  const ranks = roadmapRanks(slug, title);
  const glyph = roadmapGlyph(slug, title);
  RANK_TIERS.forEach((tier, i) => {
    const scope = RANK_SCOPE[tier];
    const inScope = items.filter((item) => {
      const d = normalizeDifficulty(item.difficulty);
      return d !== null && scope.includes(d);
    });
    // Нет вопросов нужной сложности — ранг считается по всему роадмапу, чтобы не выдавать его даром
    const pool = inScope.length > 0 ? inScope : items;
    const poolDone = pool.filter((item) => item.is_completed).length;
    badges.push({
      ...base,
      id: `rm:${slug}:${tier}`,
      title: ranks[i],
      description: RANK_HINT[tier],
      tier,
      glyph,
      progress: poolDone,
      target: pool.length,
      unlocked: pool.length > 0 && poolDone >= pool.length,
    });
  });
  return badges;
};

/** Текущий ранг роадмапа и что нужно до следующего. */
export const rankStatus = (badges: Badge[]) => {
  const ranks = badges.filter((b) => b.tier !== 'milestone');
  const current = [...ranks].reverse().find((b) => b.unlocked) ?? null;
  const next = ranks.find((b) => !b.unlocked) ?? null;
  return { current, next, left: next ? next.target - next.progress : 0 };
};

export interface CompletionStatsLike {
  total: number;
  total_completed: number;
  total_easy: number;
  easy_completed: number;
  total_medium: number;
  medium_completed: number;
  total_hard: number;
  hard_completed: number;
}

const GENERAL = 'Общие';

/** Прогресс роадмапа для «Первопроходца»: сколько вопросов пройдено из скольких. */
export interface RoadmapProgressLike {
  done: number;
  total: number;
}

export const generalBadges = (stats: CompletionStatsLike, roadmaps: RoadmapProgressLike[]): Badge[] => {
  const share = (p: number) => Math.ceil((stats.total * p) / 100);
  const steps: [number, string, BadgeTier][] = [
    [10, 'Новичок', 'milestone'],
    [25, 'Знаток', 'bronze'],
    [50, 'Эксперт', 'silver'],
    [100, 'Мастер', 'gold'],
  ];
  const badges: Badge[] = stats.total > 0
    ? steps.map(([p, title, tier]) => ({
        id: `all:${p}`,
        title,
        description: `Пройдите ${p}% всех вопросов`,
        tier,
        glyph: `${p}%`,
        group: GENERAL,
        progress: Math.min(stats.total_completed, share(p)),
        target: share(p),
        unlocked: stats.total_completed >= share(p),
      }))
    : [];
  const byDifficulty: [string, string, number, number, BadgeTier][] = [
    ['easy', 'Мастер лёгких', stats.easy_completed, stats.total_easy, 'bronze'],
    ['medium', 'Мастер средних', stats.medium_completed, stats.total_medium, 'silver'],
    ['hard', 'Мастер сложных', stats.hard_completed, stats.total_hard, 'gold'],
  ];
  for (const [key, title, doneN, totalN, tier] of byDifficulty) {
    if (totalN === 0) continue;
    badges.push({
      id: `all:${key}`,
      title,
      description: `Пройдите все вопросы этой сложности (${totalN})`,
      tier,
      glyph: key === 'easy' ? 'E' : key === 'medium' ? 'M' : 'H',
      group: GENERAL,
      progress: Math.min(doneN, totalN),
      target: totalN,
      unlocked: doneN >= totalN,
    });
  }
  // Прогресс — по роадмапу, где осталось меньше всего вопросов: «13/26» понятнее, чем «0/1»
  const nonEmpty = roadmaps.filter((r) => r.total > 0);
  if (nonEmpty.length > 0) {
    const closest = [...nonEmpty].sort((a, b) => a.total - a.done - (b.total - b.done) || b.done / b.total - a.done / a.total)[0];
    const finished = closest.done >= closest.total;
    badges.push({
      id: 'all:roadmap-finisher',
      title: 'Первопроходец',
      description: 'Пройдите любой роадмап целиком',
      tier: 'gold',
      glyph: '★',
      group: GENERAL,
      progress: Math.min(closest.done, closest.total),
      target: closest.total,
      unlocked: finished,
    });
  }
  return badges;
};

/**
 * Ближайшие значки: ещё не полученные, у которых осталось меньше всего вопросов;
 * при равенстве — где пройдена большая доля.
 */
export const nextBadges = (badges: Badge[], count = 3): Badge[] =>
  badges
    .filter((b) => !b.unlocked && b.target > 0)
    .sort((a, b) => a.target - a.progress - (b.target - b.progress) || b.progress / b.target - a.progress / a.target)
    .slice(0, count);

// ---- какие значки пользователь уже видел (чтобы поздравить с новыми один раз) ----

const seenKey = (userId: string) => `achievements:seen:v1:${userId}`;

export const loadSeen = (userId: string): Set<string> => {
  try {
    const raw = window.localStorage.getItem(seenKey(userId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
};

export const saveSeen = (userId: string, ids: Iterable<string>) => {
  try {
    window.localStorage.setItem(seenKey(userId), JSON.stringify([...ids]));
  } catch {
    /* приватный режим: поздравим ещё раз, не страшно */
  }
};

/** Новые значки: открыты, но ещё не показаны. */
export const freshUnlocks = (badges: Badge[], seen: Set<string>) => badges.filter((b) => b.unlocked && !seen.has(b.id));
