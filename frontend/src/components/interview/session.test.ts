import { describe, expect, it } from 'vitest';
import type { AIReview, Question } from '../../types';
import { buildPlan, DEFAULT_OPTIONS, eligibleQuestions, newSession, outcomeOf, summarize } from './session';

const q = (id: string, difficulty = 'easy') => ({ id, title: id, difficulty }) as unknown as Question;
const review = (score: number) => ({ score }) as AIReview;
const all = [q('a'), q('b', 'hard'), q('c'), q('d', 'hard'), q('e')];

describe('interview session', () => {
  it('filters by difficulty and unfinished, then limits the count', () => {
    const opts = { ...DEFAULT_OPTIONS, order: 'sequential' as const, difficulty: 'hard' as const, onlyNew: true };
    expect(eligibleQuestions(all, opts, new Set(['b'])).map((x) => x.id)).toEqual(['d']);
    expect(buildPlan(all, { ...opts, difficulty: '', count: 2 }, new Set(['a']))).toEqual(['b', 'c']);
    expect(buildPlan(all, { ...opts, difficulty: '', onlyNew: false, count: 0 }, new Set())).toHaveLength(5);
  });

  it('shuffles deterministically with the given random source and keeps every id once', () => {
    const plan = buildPlan(all, { ...DEFAULT_OPTIONS, onlyNew: false, count: 0 }, new Set(), () => 0);
    expect(plan).toEqual(['b', 'c', 'd', 'e', 'a']);
    expect(new Set(plan).size).toBe(5);
  });

  it('prefers the AI score over self-assessment and summarizes weak and strong questions', () => {
    expect(outcomeOf({ answer: 'x', review: review(9), self: 'missed' })).toBe('strong');
    expect(outcomeOf({ answer: 'x', review: review(7) })).toBe('ok');
    expect(outcomeOf({ answer: 'x', review: review(3) })).toBe('weak');
    expect(outcomeOf({ answer: '', self: 'knew' })).toBe('strong');
    expect(outcomeOf(undefined)).toBe('skipped');

    const s = newSession(['a', 'b', 'c', 'd'], DEFAULT_OPTIONS, 0);
    s.results = { a: { answer: 'x', review: review(8) }, b: { answer: 'y', review: review(4) }, c: { answer: '', self: 'partial' } };
    const sum = summarize(s);
    expect(sum.average).toBe(6);
    expect(sum.answered).toBe(3);
    expect(sum.strongIds).toEqual(['a']);
    expect(sum.weakIds).toEqual(['b', 'c', 'd']);
  });

  it('counts a question as failed when the reference was revealed before grading', () => {
    expect(outcomeOf({ answer: 'x', revealed: true, self: 'missed' })).toBe('weak');
    expect(outcomeOf({ answer: '', revealed: true })).toBe('weak');
    // эталон после оценки ИИ — разбор ошибок, оценка остаётся
    expect(outcomeOf({ answer: 'x', review: review(9), revealed: true })).toBe('strong');
  });
});
