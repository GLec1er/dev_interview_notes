import { describe, expect, it } from 'vitest';
import type { AIReview, Question } from '../../types';
import { buildPlan, DEFAULT_OPTIONS, eligibleQuestions, finalScore, hasOpenFollowUp, newSession, outcomeOf, scoreOf, summarize } from './session';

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

  it('grades constructor questions by the build score and counts an unsubmitted build as answered', () => {
    const order = [{ id: 'a', indent: 0 }];
    expect(outcomeOf({ answer: '', build: { order, score: 9 }, self: 'knew' })).toBe('strong');
    expect(outcomeOf({ answer: '', build: { order, score: 6 }, self: 'partial' })).toBe('weak');
    expect(outcomeOf({ answer: '', build: { order } })).toBe('ok');
    expect(outcomeOf({ answer: '', build: { order: [] } })).toBe('skipped');
    expect(outcomeOf({ answer: '', build: { order }, revealed: true, self: 'missed' })).toBe('weak');

    const s = newSession(['a', 'b'], DEFAULT_OPTIONS, 0);
    s.results = { a: { answer: '', build: { order, score: 10 } }, b: { answer: 'x', review: review(6) } };
    const sum = summarize(s);
    expect(sum.average).toBe(8);
    expect(sum.reviewed).toBe(2);
    expect(sum.strongIds).toEqual(['a']);
  });

  it('averages the build and the text for with_text and waits for both parts', () => {
    const order = [{ id: 'a', indent: 0 }];
    expect(scoreOf({ answer: 'x', withText: true, build: { order, score: 8 } })).toBeUndefined();
    expect(scoreOf({ answer: 'x', withText: true, review: review(9) })).toBeUndefined();
    expect(scoreOf({ answer: 'x', withText: true, build: { order, score: 8 }, review: review(7) })).toBe(7);
    expect(scoreOf({ answer: 'x', withText: true, build: { order, score: 10 }, textSelf: 'knew' })).toBe(9);
    // одна часть оценена — вопрос начат, но итога ещё нет
    expect(outcomeOf({ answer: 'x', withText: true, build: { order, score: 10 } })).toBe('ok');
    expect(outcomeOf({ answer: 'x', withText: true, build: { order, score: 10 }, review: review(9) })).toBe('strong');
    expect(outcomeOf({ answer: '', withText: true, revealed: true, self: 'missed' })).toBe('weak');
  });

  it('folds follow-up scores into the final one the same way as the server', () => {
    // те же примеры, что в tests/test_ai_review.py::test_final_score_weights_the_main_answer_double
    expect([finalScore(6, []), finalScore(8, [4]), finalScore(8, [0, 0]), finalScore(9, [10, 10]), finalScore(5, [6]), finalScore(7, [8])]).toEqual([6, 7, 4, 10, 5, 7]);
    const result = { answer: 'x', review: review(8), followUps: [{ question: 'a', score: 4 }, { question: 'b' }] };
    expect(scoreOf(result)).toBe(7);
    expect(outcomeOf(result)).toBe('ok');
    expect(hasOpenFollowUp(result)).toBe(true);
    expect(hasOpenFollowUp({ answer: 'x', review: review(8) })).toBe(false);
  });

  it('keeps the final score under the hints cap: follow-ups do not lift it', () => {
    // две подсказки: потолок 6; (2·6 + 10) / 3 = 7,33 → всё равно 6
    const capped = { answer: 'x', review: { ...review(6), hints: 2 }, followUps: [{ question: 'a', score: 10 }] };
    expect(scoreOf(capped)).toBe(6);
    // уточнения опускают балл как обычно
    expect(scoreOf({ ...capped, followUps: [{ question: 'a', score: 0 }] })).toBe(4);
  });
});
