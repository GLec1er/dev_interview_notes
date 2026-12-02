import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormattedText } from './FormattedText';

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

  it('does not render raw HTML (no <img>, <script>, <b>)', () => {
    const out = render(<FormattedText text={'<img src=x onerror=alert(1)> <script>alert(1)</script> <b>x</b>'} />).container;
    expect(out.querySelector('img, script, b')).toBeNull();
  });

  it('decodes HTML entities as text', () => {
    expect(plain('a &lt; b &amp; c')).toBe('a < b & c');
  });

  it('keeps dunder names literal: __init__, __name__ == "__main__"', () => {
    const out = render(<FormattedText text={'Вызывается `__init__`, а проверка if __name__ == "__main__" и __all__'} />).container;
    expect(out.querySelector('strong')).toBeNull();
    expect(out.textContent).toBe('Вызывается __init__, а проверка if __name__ == "__main__" и __all__');
  });

  it('still renders __bold phrase__ with spaces as bold', () => {
    const out = render(<FormattedText text="Это __очень важно__ знать" />).container;
    expect(out.querySelector('strong')?.textContent).toBe('очень важно');
  });

  it('does not italicize intraword asterisks (a*b*c, 2*3*4)', () => {
    const out = render(<FormattedText text="Выражения a*b*c и 2*3*4 остаются как есть" />).container;
    expect(out.querySelector('em')).toBeNull();
    expect(out.textContent).toBe('Выражения a*b*c и 2*3*4 остаются как есть');
  });

  it('keeps *args and **kwargs in signatures', () => {
    const out = render(<FormattedText text="def f(*args, **kwargs)" />).container;
    expect(out.querySelector('em, strong')).toBeNull();
    expect(out.textContent).toBe('def f(*args, **kwargs)');
  });

  it('renders ordered lists and nested emphasis in list items', () => {
    const out = render(<FormattedText text={'1. первый\n2. **второй**'} />).container;
    expect(out.querySelectorAll('ol > li')).toHaveLength(2);
    expect(out.querySelector('li strong')?.textContent).toBe('второй');
  });

  it('turns single newlines into <br> and keeps paragraphs separate', () => {
    const out = render(<FormattedText text={'строка 1\nстрока 2\n\nабзац 2'} />).container;
    expect(out.querySelectorAll('br')).toHaveLength(1);
    expect(out.textContent).toContain('строка 1');
    expect(out.textContent).toContain('абзац 2');
  });

  it('renders safe links with rel=noopener and drops javascript: URLs', () => {
    const out = render(
      <FormattedText text="[docs](https://docs.python.org) и [bad](javascript:alert(1))" />,
    ).container;
    const links = Array.from(out.querySelectorAll('a'));
    expect(links[0]).toHaveAttribute('href', 'https://docs.python.org');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links.every((a) => !(a.getAttribute('href') ?? '').startsWith('javascript:'))).toBe(true);
  });

  it('works for heading variants without wrapping the whole text in markup', () => {
    const out = render(<FormattedText text="Заголовок `code` __init__" variant="h5" component="div" />).container;
    expect(out.querySelector('code')?.textContent).toBe('code');
    expect(out.textContent).toBe('Заголовок code __init__');
  });

  it('handles empty input', () => {
    expect(plain('')).toBe('');
  });
});
