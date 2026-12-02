import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE, applyPatch, parseListState, serializeListState } from './urlState';

const parse = (qs: string) => parseListState(new URLSearchParams(qs));

describe('parseListState', () => {
  it('returns defaults for empty params', () => {
    expect(parse('')).toEqual(DEFAULT_STATE);
  });

  it('parses all valid params', () => {
    expect(parse('category=python&q=hooks&difficulty=hard&status=done&sort=title&dir=asc&page=3&limit=20')).toEqual({
      category: 'python',
      q: 'hooks',
      difficulty: 'hard',
      completed: true,
      sort: 'title',
      dir: 'asc',
      page: 3,
      limit: 20,
    });
  });

  it('maps status=todo to completed=false', () => {
    expect(parse('status=todo').completed).toBe(false);
  });

  it.each(['page=0', 'page=-2', 'page=abc', 'page=1.5', 'page=', 'page=99999999999'])('falls back for invalid %s', (qs) => {
    expect(parse(qs).page).toBe(1);
  });

  it.each(['limit=7', 'limit=0', 'limit=1000', 'limit=x'])('falls back for invalid %s', (qs) => {
    expect(parse(qs).limit).toBe(10);
  });

  it('falls back per field without affecting valid ones', () => {
    const s = parse('difficulty=impossible&status=maybe&sort=id&dir=up&page=2');
    expect(s).toMatchObject({ difficulty: '', completed: undefined, sort: 'updated_at', dir: 'desc', page: 2 });
  });

  it('trims q and ignores overlong q', () => {
    expect(parse('q=%20%20abc%20').q).toBe('abc');
    expect(parse(`q=${'x'.repeat(201)}`).q).toBe('');
  });
});

describe('serializeListState', () => {
  it('omits defaults', () => {
    expect(serializeListState(DEFAULT_STATE).toString()).toBe('');
  });

  it('writes only non-default values', () => {
    const qs = serializeListState({ ...DEFAULT_STATE, difficulty: 'hard', page: 2, limit: 50, completed: false, dir: 'asc' });
    expect(qs.toString()).toBe('difficulty=hard&status=todo&dir=asc&page=2&limit=50');
  });

  it('keeps foreign params and round-trips', () => {
    const state = { ...DEFAULT_STATE, category: 'react', q: 'a b', sort: 'title', page: 4 };
    const qs = serializeListState(state, new URLSearchParams('utm=1&page=9'));
    expect(qs.get('utm')).toBe('1');
    expect(parseListState(qs)).toEqual(state);
  });
});

describe('applyPatch', () => {
  it('resets page when a filter changes', () => {
    expect(applyPatch({ ...DEFAULT_STATE, page: 3 }, { difficulty: 'easy' }).page).toBe(1);
  });

  it('keeps the explicit page when only page changes', () => {
    expect(applyPatch(DEFAULT_STATE, { page: 4 }).page).toBe(4);
  });
});
