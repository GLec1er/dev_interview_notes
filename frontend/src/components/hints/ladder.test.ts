import { describe, expect, it } from 'vitest';
import { capLevel, capScore, hintsText, nextHintCost } from './ladder';

describe('hint ladder', () => {
  it('caps the AI score the same way as the server: 10 / 8 / 6', () => {
    expect(capScore(10, 0)).toBe(10);
    expect(capScore(9, 1)).toBe(8);
    expect(capScore(7, 1)).toBe(7);
    expect(capScore(9, 2)).toBe(6);
    expect(capScore(3, 2)).toBe(3);
  });

  it('keeps «Прошёл» after one hint and turns it into «Частично» after two', () => {
    expect(capLevel('passed', 1)).toBe('passed');
    expect(capLevel('passed', 2)).toBe('partial');
    expect(capLevel('failed', 2)).toBe('failed');
  });

  it('speaks Russian plurals and explains the price of the next hint', () => {
    expect(hintsText(1)).toBe('1 подсказка');
    expect(hintsText(2)).toBe('2 подсказки');
    expect(nextHintCost(0)).toMatch(/«Прошёл»/);
    expect(nextHintCost(1)).toMatch(/«Частично»/);
  });
});
