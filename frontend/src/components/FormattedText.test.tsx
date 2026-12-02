import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormattedText } from './FormattedText';

const html = (text: string) => render(<FormattedText text={text} />).container.innerHTML;
const plain = (text: string) => render(<FormattedText text={text} />).container.textContent;

describe('FormattedText golden cases', () => {
  it('keeps __name__ readable instead of turning it bold', () => {
    const out = render(<FormattedText text="Метод __init__ вызывается при создании" />).container;
    expect(out.textContent).toBe('Метод __init__ вызывается при создании');
    expect(out.querySelector('strong')).toBeNull();
  });

  it('does not italicize snake_case identifiers', () => {
    const out = render(<FormattedText text="Переменная snake_case_name и другая_one" />).container;
    expect(out.querySelector('em')).toBeNull();
    expect(out.textContent).toContain('snake_case_name');
  });

  it('keeps N*M with digits intact (no italics inside words)', () => {
    const out = render(<FormattedText text="Сложность O(N*M) при N*M клетках" />).container;
    expect(out.querySelector('em')).toBeNull();
    expect(out.textContent).toBe('Сложность O(N*M) при N*M клетках');
  });

  it('renders escaped asterisks literally', () => {
    const out = render(<FormattedText text={'Умножение \\*args и \\*\\*kwargs'} />).container;
    expect(out.textContent).toBe('Умножение *args и **kwargs');
    expect(out.querySelector('strong')).toBeNull();
  });

  it('renders **bold**, *italic* and `code`', () => {
    const out = render(<FormattedText text="Это **важно**, *слегка* и `x = 1`" />).container;
    expect(out.querySelector('strong')?.textContent).toBe('важно');
    expect(out.querySelector('em')?.textContent).toBe('слегка');
    expect(out.querySelector('code')?.textContent).toBe('x = 1');
  });

  it('renders dash lists as list items', () => {
    const out = render(<FormattedText text={'- первый\n- второй'} />).container;
    expect(out.querySelectorAll('li')).toHaveLength(2);
  });

  it('leaves HTML entities untouched and does not execute markup', () => {
    expect(plain('a &lt; b &amp; c')).toBe('a &lt; b &amp; c');
    expect(html('<img src=x onerror=alert(1)>')).not.toContain('<img');
  });

  it('handles empty input', () => {
    expect(plain('')).toBe('');
  });
});
