import { describe, expect, it } from 'vitest';
import { pickLine } from '../../components/ui/bitVoice';
import { difficultyLine, sortLine, statusLine } from './bitLines';
import { LIST_MODES, listModeOf } from './listMode';

describe('Bit lines', () => {
  it('has a line and a mode for every sort option', () => {
    for (const key of Object.keys(LIST_MODES)) {
      const [sort, dir] = key.split(':');
      expect(sortLine(sort, dir).text).toBeTruthy();
      expect(sortLine(sort, dir).tone).toBe(LIST_MODES[key].tone);
    }
  });

  it('falls back to the default mode for an unknown sort', () => {
    expect(listModeOf('updated_at', 'asc')).toBe(LIST_MODES['updated_at:desc']);
    expect(sortLine('updated_at', 'asc').text).toBeTruthy();
  });

  it('does not repeat the previous line', () => {
    const picks = Array.from({ length: 6 }, () => pickLine('alternate', ['a', 'b']));
    picks.slice(1).forEach((p, i) => expect(p).not.toBe(picks[i]));
  });

  it('puts counts into difficulty and status lines with correct plural', () => {
    expect(difficultyLine('medium', 689).text).toMatch(/689 вопросов/);
    expect(statusLine('new', { fresh: 1, review: 0, passed: 0 }).text).toMatch(/1 вопрос ждёт /);
    expect(statusLine('done', { fresh: 0, review: 0, passed: 3 }).text).toMatch(/3 вопроса\./);
    expect(statusLine('review', { fresh: 5, review: 0, passed: 0 }).text).toMatch(/Слабых мест нет/);
    expect(statusLine('due', { fresh: 0, review: 0, passed: 2, due: 0 }).text).toMatch(/На сегодня всё повторено/);
    expect(statusLine('due', { fresh: 0, review: 0, passed: 5, due: 5 }).text).toMatch(/5 вопросов/);
    expect(statusLine('new', { fresh: 1096, review: 2, passed: 2 }).text).toMatch(/1096 вопросов/);
    expect(statusLine('done', null).tone).toBe('calm');
  });
});
