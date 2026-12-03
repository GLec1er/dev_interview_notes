import { describe, expect, it } from 'vitest';
import { collectOutline, describeUrl, parseSources } from './contentOutline';
import type { ContentBlock } from '../types';

describe('contentOutline', () => {
  it('collects headings with stable ids and strips markdown', () => {
    const blocks = [
      { type: 'paragraph', data: { text: 'lead' } },
      { type: 'heading', data: { text: 'Идея `is_pal`', level: 2 } },
      { type: 'code', data: { code: 'x', language: 'python' } },
      { type: 'heading', data: { text: 'Сложность', level: 2 } },
    ] as ContentBlock[];
    expect(collectOutline(blocks, 'a1')).toEqual([
      { id: 'a1-1', title: 'Идея is_pal' },
      { id: 'a1-3', title: 'Сложность' },
    ]);
  });

  it('parses source lines with and without a company label', () => {
    expect(parseSources('- https://docs.python.org/3/library/abc.html\n- Яндекс: https://ya.ru/jobs')).toEqual([
      { label: undefined, url: 'https://docs.python.org/3/library/abc.html' },
      { label: 'Яндекс', url: 'https://ya.ru/jobs' },
    ]);
  });

  it('returns null for free text so it is rendered as markdown', () => {
    expect(parseSources('Просто текст без ссылок')).toBeNull();
  });

  it('splits a url into host and readable path', () => {
    expect(describeUrl('https://www.example.com/a/b/')).toEqual({ host: 'example.com', path: '/a/b' });
  });
});
