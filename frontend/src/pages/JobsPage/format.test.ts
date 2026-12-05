import { describe, expect, it } from 'vitest';
import { companyHue, countriesLine, descriptionBlocks, monogram } from './format';

describe('monogram', () => {
  it('takes initials of the first two words', () => {
    expect(monogram('Kraken Technologies')).toBe('KT');
    expect(monogram('Johnson & Johnson')).toBe('JJ');
    expect(monogram('Sber')).toBe('S');
    expect(monogram('  ')).toBe('?');
  });

  it('gives a company the same hue every time', () => {
    expect(companyHue('Citi')).toBe(companyHue('citi'));
    expect(companyHue('Citi')).toBeGreaterThanOrEqual(0);
    expect(companyHue('Citi')).toBeLessThan(360);
  });
});

describe('countriesLine', () => {
  it('shows flags, names and the rest as a count', () => {
    expect(countriesLine(['US', 'DE', 'FR'], 2)).toBe('🇺🇸 США, 🇩🇪 Германия, ещё 1');
  });
});

describe('descriptionBlocks', () => {
  it('reads Ashby-style headings and bullets', () => {
    const text =
      "Intro line.\n\nWHAT YOU'LL DO\n\n - Build agents\n - Ship evals\n\nRequirements:\n- Python";
    expect(descriptionBlocks(text)).toEqual([
      { kind: 'para', text: 'Intro line.' },
      { kind: 'heading', text: "WHAT YOU'LL DO" },
      { kind: 'list', items: ['Build agents', 'Ship evals'] },
      { kind: 'heading', text: 'Requirements' },
      { kind: 'list', items: ['Python'] },
    ]);
  });

  it('splits an inline « * » list (Sber)', () => {
    expect(
      descriptionBlocks('О команде.\n* разработка API * разработка RAG * оптимизация'),
    ).toEqual([
      { kind: 'para', text: 'О команде.' },
      { kind: 'list', items: ['разработка API', 'разработка RAG', 'оптимизация'] },
    ]);
  });

  it('pulls known headings out of a one-line Workday text and chunks long paragraphs', () => {
    const intro = Array.from(
      { length: 8 },
      (_, i) => `Sentence number ${i} is about the company and its culture.`,
    ).join(' ');
    const blocks = descriptionBlocks(
      `${intro} About the Team Join the AI team. Responsibilities Build things.`,
    );
    expect(blocks.filter((b) => b.kind === 'heading')).toEqual([
      { kind: 'heading', text: 'About the Team' },
      { kind: 'heading', text: 'Responsibilities' },
    ]);
    expect(blocks.filter((b) => b.kind === 'para').length).toBeGreaterThan(2);
  });
});
