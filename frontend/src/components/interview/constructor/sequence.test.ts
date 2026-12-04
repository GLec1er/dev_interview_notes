import { describe, expect, it } from 'vitest';
import type { ConstructorStep, ContentBlock } from '../../../types';
import {
  findSequenceSolution,
  findSequenceTask,
  insertStep,
  moveStep,
  scoreSequence,
  shiftIndent,
  withoutConstructor,
  type PlacedStep,
} from './sequence';

/** Эталон из 7 шагов: a b c [d e] f g, где d и e — тело цикла c. */
const solution: ConstructorStep[] = [
  { id: 'a', text: 'A', indent: 0 },
  { id: 'b', text: 'B', indent: 0 },
  { id: 'c', text: 'C', indent: 0 },
  { id: 'd', text: 'D', indent: 1 },
  { id: 'e', text: 'E', indent: 1 },
  { id: 'f', text: 'F', indent: 0 },
  { id: 'g', text: 'G', indent: 0 },
];
const exact = (): PlacedStep[] => solution.map(({ id, indent }) => ({ id, indent }));

describe('scoreSequence', () => {
  it('gives 10 for the reference order and nesting', () => {
    const r = scoreSequence(solution, exact());
    expect(r.score).toBe(10);
    expect(r.marks.every((m) => m === 'ok')).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it('one swap still passes (8), two swaps are partial (7)', () => {
    const one = moveStep(exact(), 0, 1); // b a c d e f g
    expect(scoreSequence(solution, one).score).toBe(8);
    expect(scoreSequence(solution, one).marks.filter((m) => m === 'order')).toHaveLength(1);
    const two = moveStep(one, 5, 6); // b a c d e g f
    expect(scoreSequence(solution, two).score).toBe(7);
  });

  it('takes a point per wrong nesting and two per distractor', () => {
    const flat = exact().map((s) => ({ ...s, indent: 0 }));
    const r = scoreSequence(solution, flat);
    expect(r.score).toBe(8);
    expect(r.marks.filter((m) => m === 'indent')).toHaveLength(2);

    const withExtra = insertStep(exact(), 'x', 2);
    const e = scoreSequence(solution, withExtra);
    expect(e.score).toBe(8);
    expect(e.marks[2]).toBe('extra');
  });

  it('reports missing steps and never goes below zero', () => {
    const r = scoreSequence(solution, [{ id: 'a', indent: 0 }, { id: 'b', indent: 0 }]);
    expect(r.score).toBe(2);
    expect(r.missing).toEqual(['c', 'd', 'e', 'f', 'g']);
    const junk = ['x', 'y', 'z'].map((id) => ({ id, indent: 0 }));
    expect(scoreSequence(solution, junk).score).toBe(0);
    expect(scoreSequence(solution, []).score).toBe(0);
  });

  it('reversed order keeps a single step in place', () => {
    const r = scoreSequence(solution, [...exact()].reverse());
    expect(r.score).toBe(1);
    expect(r.marks.filter((m) => m !== 'order')).toHaveLength(1);
  });
});

describe('editing helpers', () => {
  it('moves a step and ignores out-of-range moves', () => {
    const order = exact();
    expect(moveStep(order, 6, 0).map((s) => s.id).join('')).toBe('gabcdef');
    expect(moveStep(order, 0, 9)).toBe(order);
  });

  it('limits nesting to one level deeper than the previous row', () => {
    const order = [{ id: 'a', indent: 0 }, { id: 'b', indent: 0 }];
    expect(shiftIndent(order, 0, 1)).toBe(order); // первая строка всегда без отступа
    const once = shiftIndent(order, 1, 1);
    expect(once[1].indent).toBe(1);
    expect(shiftIndent(once, 1, 1)).toBe(once);
    expect(shiftIndent(once, 1, -5)[1].indent).toBe(0);
  });

  it('inserts with the nesting of the row above', () => {
    const order = [{ id: 'a', indent: 0 }, { id: 'b', indent: 1 }];
    expect(insertStep(order, 'c')).toEqual([...order, { id: 'c', indent: 1 }]);
    expect(insertStep(order, 'c', 0)[0]).toEqual({ id: 'c', indent: 0 });
  });
});

describe('content blocks', () => {
  const question: ContentBlock[] = [
    { type: 'paragraph', data: { text: 'Условие' } },
    { type: 'constructor', data: { kind: 'sequence', prompt: 'Соберите', pieces: [{ id: 'a', text: 'A' }] } },
  ];
  const answer: ContentBlock[] = [
    { type: 'paragraph', data: { text: 'Суть' } },
    { type: 'constructor', data: { kind: 'sequence', solution } },
  ];

  it('finds the task in the question and the solution in the answer', () => {
    expect(findSequenceTask(question)).toEqual({ prompt: 'Соберите', pieces: [{ id: 'a', text: 'A' }], mode: 'replace' });
    const withText: ContentBlock = { type: 'constructor', data: { ...question[1].data!, kind: 'sequence', mode: 'with_text', text_prompt: 'Объясните' } };
    expect(findSequenceTask([withText])).toMatchObject({ mode: 'with_text', textPrompt: 'Объясните' });
    const noPrompt: ContentBlock = { type: 'constructor', data: { ...question[1].data!, kind: 'sequence', mode: 'with_text' } };
    expect(findSequenceTask([noPrompt])?.mode).toBe('replace');
    expect(findSequenceTask(answer)).toBeNull();
    expect(findSequenceSolution(answer)).toBe(solution);
    expect(findSequenceSolution(undefined)).toBeNull();
    expect(withoutConstructor(question)).toHaveLength(1);
  });
});
