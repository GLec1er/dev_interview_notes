import { describe, expect, it } from 'vitest';
import { newSession, DEFAULT_OPTIONS } from '../../components/interview/session';
import type { MasteryLevel, Question } from '../../types';
import {
  DEFAULT_STATE,
  activeFilterCount,
  applyPatch,
  categoriesOf,
  companyBitLine,
  countByDifficulty,
  countLevels,
  filterAndSort,
  lastInterviewOf,
  parseState,
  serializeState,
} from './companyView';

const q = (
  id: string,
  title: string,
  difficulty: Question['difficulty'],
  category = 'c1',
  name = 'Python',
) =>
  ({
    id,
    title,
    difficulty,
    slug: id,
    category_id: category,
    category: { id: category, name },
  }) as unknown as Question;

const questions = [
  q('a', 'Бета', 'medium'),
  q('b', 'Альфа', 'easy'),
  q('c', 'Гамма', 'hard', 'c2', 'SQL'),
  q('d', 'Дельта', 'easy'),
];
const levels: Record<string, MasteryLevel> = { a: 'passed', b: 'partial', c: 'failed' };
const levelOf = (id: string) => levels[id] ?? null;
const ctx = { levelOf, favorites: new Set(['d']) };

describe('url state', () => {
  it('round-trips and drops defaults and garbage', () => {
    const params = new URLSearchParams('status=failed&sort=weak&page=3&difficulty=bogus&utm=x');
    const state = parseState(params);
    expect(state).toEqual({ ...DEFAULT_STATE, status: 'failed', sort: 'weak', page: 3 });
    expect(serializeState(state, params).toString()).toBe('utm=x&status=failed&sort=weak&page=3');
    expect(serializeState(DEFAULT_STATE).toString()).toBe('');
  });

  it('resets the page on any change except paging', () => {
    const state = { ...DEFAULT_STATE, page: 4 };
    expect(applyPatch(state, { status: 'new' }).page).toBe(1);
    expect(applyPatch(state, { page: 2 }).page).toBe(2);
    expect(activeFilterCount({ ...DEFAULT_STATE, q: 'x', sort: 'title', status: 'fav' })).toBe(2);
  });
});

describe('progress breakdown', () => {
  it('counts levels and passed by difficulty', () => {
    expect(countLevels(questions, levelOf)).toEqual({
      total: 4,
      passed: 1,
      partial: 1,
      failed: 1,
      new: 1,
    });
    expect(countByDifficulty(questions, levelOf)).toEqual([
      { difficulty: 'easy', total: 2, passed: 0 },
      { difficulty: 'medium', total: 1, passed: 1 },
      { difficulty: 'hard', total: 1, passed: 0 },
    ]);
    expect(categoriesOf(questions).map((c) => c.name)).toEqual(['Python', 'SQL']);
  });
});

describe('filterAndSort', () => {
  const ids = (state: Partial<typeof DEFAULT_STATE>) =>
    filterAndSort(questions, { ...DEFAULT_STATE, ...state }, ctx).map((x) => x.id);

  it('filters by status, favorites, category and search', () => {
    expect(ids({ status: 'new' })).toEqual(['d']);
    expect(ids({ status: 'partial' })).toEqual(['b']);
    expect(ids({ status: 'fav' })).toEqual(['d']);
    expect(ids({ category: 'c2' })).toEqual(['c']);
    expect(ids({ q: 'ЛЬФ', difficulty: 'easy' })).toEqual(['b']);
  });

  it('sorts weak first, by difficulty and by title', () => {
    expect(ids({ sort: 'weak' })).toEqual(['c', 'b', 'd', 'a']);
    expect(ids({ sort: 'difficulty' })).toEqual(['b', 'd', 'a', 'c']);
    expect(ids({ sort: 'title' })).toEqual(['b', 'a', 'c', 'd']);
    expect(ids({})).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('lastInterviewOf', () => {
  const known = new Set(['a', 'b', 'c']);

  it('summarizes an unfinished session and points to the first open question', () => {
    const s = newSession(['gone', 'a', 'b', 'c'], DEFAULT_OPTIONS, 1000);
    s.results = {
      a: { answer: 'ответ', review: { score: 9 } as never },
      c: { answer: '', self: 'missed' },
    };
    const last = lastInterviewOf(s, known);
    expect(last).toMatchObject({
      finished: false,
      total: 3,
      answered: 2,
      average: 9,
      resumeIndex: 1,
      strong: 1,
    });
  });

  it('ignores missing sessions and sessions without known questions', () => {
    expect(lastInterviewOf(null, known)).toBeNull();
    expect(lastInterviewOf(newSession(['x'], DEFAULT_OPTIONS), known)).toBeNull();
  });
});

describe('companyBitLine', () => {
  const counts = (passed: number, partial = 0, failed = 0, total = 5) => ({
    total,
    passed,
    partial,
    failed,
    new: total - passed - partial - failed,
  });

  it('picks the line by progress', () => {
    expect(companyBitLine('AMD', counts(0, 0, 0, 0), null)).toBeNull();
    expect(companyBitLine('AMD', counts(0), null)?.key).toBe('company:start');
    expect(companyBitLine('AMD', counts(2), null)?.key).toBe('company:progress');
    expect(companyBitLine('AMD', counts(2, 1), null)?.key).toBe('company:weak');
    expect(companyBitLine('AMD', counts(5), null)?.tone).toBe('cheer');
    const paused = {
      finished: false,
      startedAt: 0,
      total: 4,
      answered: 1,
      average: null,
      strong: 0,
      weak: 0,
      resumeIndex: 1,
    };
    expect(companyBitLine('AMD', counts(2, 1), paused)?.key).toBe('company:resume');
  });
});
