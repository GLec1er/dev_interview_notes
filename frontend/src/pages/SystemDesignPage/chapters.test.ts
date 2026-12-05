import { describe, expect, it } from 'vitest';
import shell from '../../../public/sd-lab/chapters.js?raw';
import { SD_BOOKS, SD_CHAPTERS } from './chapters';

/** Список глав в React — копия CH и BOOKS из симулятора: новая глава в public/sd-lab должна попасть и сюда. */
const fromShell = () => {
  const win: Record<string, unknown> = {};
  const run = new Function('window', 'matchMedia', 'document', 'localStorage', 'location', shell);
  run(
    win,
    () => ({ matches: false, addEventListener() {} }),
    { documentElement: { dataset: {} }, querySelector: () => null, cookie: '' },
    { getItem: () => null, setItem() {} },
    { search: '' },
  );
  return {
    chapters: win.SD_CHAPTERS as unknown[],
    books: win.SD_BOOKS as { id: string; title: string; own?: boolean }[],
  };
};

describe('SD_CHAPTERS', () => {
  it('совпадает со списком глав симулятора', () => {
    const { chapters, books } = fromShell();
    expect(JSON.parse(JSON.stringify(chapters))).toEqual(SD_CHAPTERS);
    expect(books.map(({ id, title, own }) => ({ id, title, ...(own ? { own } : {}) }))).toEqual(
      SD_BOOKS,
    );
  });
});
