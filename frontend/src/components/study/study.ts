import type { BitTone } from '../ui/bitVoice';
import { pickLine } from '../ui/bitVoice';
import { plural } from '../../utils/difficulty';
import type { MasteryLevel, QuestionAttempt, StudyStreak } from '../../types';

/** Логика «регулярности» без React: реплики Бита про цель и серию, подписи истории оценок. */

export const DAYS: [string, string, string] = ['день', 'дня', 'дней'];
export const days = (n: number) => `${n} ${plural(n, DAYS)}`;
export const QUESTIONS: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

/** Варианты цели в меню; можно задать и своё число. */
export const GOAL_PRESETS = [3, 5, 10, 20] as const;
export const GOAL_MAX = 100;

export type CheerKind = 'goal' | 'streak';
export interface Cheer {
  kinds: CheerKind[];
  text: string;
  tone: BitTone;
}

/** Сегодняшний день (по Москве) — последний в полоске, его отдаёт сервер. */
export const todayOf = (s: StudyStreak) => s.days[s.days.length - 1]?.date ?? '';

/**
 * Что отметить после новой оценки: сравниваем прошлый и новый ответ /me/streak. Только переходы —
 * при загрузке страницы Бит молчит. Каждое событие — не чаще раза в день (``seen``: вид → дата).
 */
export const cheerFor = (prev: StudyStreak | undefined, next: StudyStreak, seen: Partial<Record<CheerKind, string>>): Cheer | null => {
  if (!prev) return null;
  const today = todayOf(next);
  if (!today || todayOf(prev) !== today) return null;
  const goal = next.daily_goal;
  const goalReached = goal !== null && prev.today_count < goal && next.today_count >= goal && seen.goal !== today;
  const streakGrew = !prev.active_today && next.active_today && next.streak >= 2 && seen.streak !== today;
  if (goalReached && streakGrew) {
    return { kinds: ['goal', 'streak'], tone: 'fire', text: `Цель на день взята, и серия — ${days(next.streak)} подряд! Бип-бип!` };
  }
  if (goalReached) {
    return {
      kinds: ['goal'],
      tone: 'cheer',
      text: pickLine('goal:done', [
        `Цель на сегодня взята: ${next.today_count} ${plural(next.today_count, QUESTIONS)}. Дальше — уже бонус.`,
        'Дневная норма есть! Можно отдыхать с чистой совестью.',
        'Цель выполнена. Мозг доволен, я тоже.',
      ]),
    };
  }
  if (streakGrew) {
    const best = next.streak >= next.best_streak && next.streak > 2;
    return {
      kinds: ['streak'],
      tone: 'cheer',
      text: best ? `Серия ${days(next.streak)} подряд — это твой рекорд!` : `Серия ${days(next.streak)} подряд. Так и закрепляется.`,
    };
  }
  return null;
};

// ---- запоминание «уже поздравил сегодня» ----

const SEEN_KEY = 'ib:study-cheers';

export const loadSeen = (): Partial<Record<CheerKind, string>> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

export const saveSeen = (kinds: CheerKind[], today: string) => {
  try {
    const seen = loadSeen();
    for (const k of kinds) seen[k] = today;
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // приватный режим: в худшем случае Бит поздравит ещё раз
  }
};

// ---- история оценок ----

const DAY_FMT = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' });
/** «5 дек.» — день по Москве, как у повторений. */
export const attemptDate = (iso: string) => DAY_FMT.format(new Date(iso)).replace('.', '');

const SHORT: Record<MasteryLevel, string> = { passed: 'прошёл', partial: 'частично', failed: 'не прошёл' };
const TIMES: [string, string, string] = ['раз', 'раза', 'раз'];

/** «Пробовал 3 раза». */
export const attemptsTitle = (n: number) => `Пробовал ${n} ${plural(n, TIMES)}`;

/** «Пробовал 3 раза: не прошёл → частично → прошёл» — для aria-label. */
export const historySummary = (items: QuestionAttempt[]) =>
  items.length === 0 ? 'Оценок пока нет' : `${attemptsTitle(items.length)}: ${items.map((i) => SHORT[i.level]).join(' → ')}`;

/** Динамика по двум последним оценкам: растёт, падает или держится. */
export const trendOf = (items: QuestionAttempt[]): 'up' | 'down' | 'flat' | null => {
  if (items.length < 2) return null;
  const rank: Record<MasteryLevel, number> = { failed: 0, partial: 1, passed: 2 };
  const [a, b] = [items[items.length - 2], items[items.length - 1]];
  const diff = rank[b.level] - rank[a.level] || (a.ai_score !== null && b.ai_score !== null ? b.ai_score - a.ai_score : 0);
  return diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
};
