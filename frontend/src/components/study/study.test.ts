import { describe, expect, it } from 'vitest';
import type { QuestionAttempt, StudyStreak } from '../../types';
import { attemptDate, cheerFor, historySummary, trendOf } from './study';

const streak = (over: Partial<StudyStreak> = {}): StudyStreak => ({
  daily_goal: 5,
  today_count: 0,
  streak: 3,
  best_streak: 10,
  active_today: false,
  days: [
    { date: '2026-12-07', count: 2 },
    { date: '2026-12-08', count: 0 },
  ],
  ...over,
});

describe('cheerFor', () => {
  it('stays silent on first load and without transitions', () => {
    expect(cheerFor(undefined, streak({ today_count: 7, active_today: true }), {})).toBeNull();
    const s = streak({ today_count: 6, active_today: true, streak: 4 });
    expect(cheerFor(s, { ...s, today_count: 7 }, {})).toBeNull();
  });

  it('cheers when the daily goal is reached, once a day', () => {
    const prev = streak({ today_count: 4, active_today: true, streak: 4 });
    const next = { ...prev, today_count: 5 };
    expect(cheerFor(prev, next, {})).toMatchObject({ kinds: ['goal'], tone: 'cheer' });
    expect(cheerFor(prev, next, { goal: '2026-12-08' })).toBeNull();
    // вчерашнее поздравление сегодня не мешает
    expect(cheerFor(prev, next, { goal: '2026-12-07' })).not.toBeNull();
  });

  it('cheers the streak on the first mark of the day only when it is at least two days', () => {
    const prev = streak();
    const cheer = cheerFor(prev, streak({ today_count: 1, active_today: true, streak: 4 }), {});
    expect(cheer).toMatchObject({ kinds: ['streak'] });
    expect(cheer?.text).toContain('4 дня');
    expect(cheerFor(streak({ streak: 0 }), streak({ today_count: 1, active_today: true, streak: 1 }), {})).toBeNull();
    // рекорд отмечается особо
    expect(cheerFor(prev, streak({ today_count: 1, active_today: true, streak: 11, best_streak: 11 }), {})?.text).toContain('рекорд');
  });

  it('joins goal and streak when both happen with one mark', () => {
    const cheer = cheerFor(streak({ daily_goal: 1 }), streak({ daily_goal: 1, today_count: 1, active_today: true, streak: 5 }), {});
    expect(cheer?.kinds).toEqual(['goal', 'streak']);
    expect(cheer?.text).toContain('5 дней');
  });

  it('ignores a day change between responses and goals that are off', () => {
    const prev = streak({ today_count: 4, days: [{ date: '2026-12-07', count: 4 }] });
    expect(cheerFor(prev, streak({ today_count: 5, active_today: true, streak: 3 }), { streak: '2026-12-08' })).toBeNull();
    expect(cheerFor(streak({ daily_goal: null, active_today: true }), streak({ daily_goal: null, today_count: 50, active_today: true }), {})).toBeNull();
  });
});

const attempt = (level: QuestionAttempt['level'], ai_score: number | null = null, created_at = '2026-12-05T09:00:00Z'): QuestionAttempt => ({ level, ai_score, created_at });

describe('history helpers', () => {
  it('summarises the attempts in order', () => {
    expect(historySummary([attempt('failed'), attempt('partial'), attempt('passed')])).toBe('Пробовал 3 раза: не прошёл → частично → прошёл');
    expect(historySummary([attempt('passed')])).toBe('Пробовал 1 раз: прошёл');
    expect(historySummary([])).toBe('Оценок пока нет');
  });

  it('detects the trend by level, then by AI score', () => {
    expect(trendOf([attempt('passed')])).toBeNull();
    expect(trendOf([attempt('failed'), attempt('partial')])).toBe('up');
    expect(trendOf([attempt('passed'), attempt('partial')])).toBe('down');
    expect(trendOf([attempt('partial', 5), attempt('partial', 7)])).toBe('up');
    expect(trendOf([attempt('partial'), attempt('partial')])).toBe('flat');
  });

  it('formats the date by Moscow day', () => {
    // 22:30 UTC — уже следующий день по Москве
    expect(attemptDate('2026-12-04T22:30:00Z')).toMatch(/^5 дек/);
  });
});
