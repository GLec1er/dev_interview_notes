import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE, applyPatch, parseListState, serializeListState, statusFilter } from './urlState';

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
      status: 'done',
      sort: 'title',
      dir: 'asc',
      page: 3,
      limit: 20,
    });
  });

  it.each(['new', 'review', 'done', 'todo'])('keeps status=%s', (status) => {
    expect(parse(`status=${status}`).status).toBe(status);
  });

  it.each(['page=0', 'page=-2', 'page=abc', 'page=1.5', 'page=', 'page=99999999999'])('falls back for invalid %s', (qs) => {
    expect(parse(qs).page).toBe(1);
  });

  it.each(['limit=7', 'limit=0', 'limit=1000', 'limit=x'])('falls back for invalid %s', (qs) => {
    expect(parse(qs).limit).toBe(10);
  });

  it('falls back per field without affecting valid ones', () => {
    const s = parse('difficulty=impossible&status=maybe&sort=id&dir=up&page=2');
    expect(s).toMatchObject({ difficulty: '', status: '', sort: 'updated_at', dir: 'desc', page: 2 });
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
    const qs = serializeListState({ ...DEFAULT_STATE, difficulty: 'hard', page: 2, limit: 50, status: 'review', dir: 'asc' });
    expect(qs.toString()).toBe('difficulty=hard&status=review&dir=asc&page=2&limit=50');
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

describe('statusFilter', () => {
  it('maps statuses to API params', () => {
    expect(statusFilter('')).toEqual({});
    expect(statusFilter('new')).toEqual({ progress: 'new' });
    expect(statusFilter('review')).toEqual({ progress: 'review' });
    expect(statusFilter('done')).toEqual({ progress: 'passed' });
    expect(statusFilter('todo')).toEqual({ isCompleted: false });
  });
});
