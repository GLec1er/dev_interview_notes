/**
 * Не-компонентная часть мелочей шагов (common.tsx держит только компоненты ради fast refresh): цвета потоков
 * и методов, переход к карточке со вспышкой, id для DOM и токенизаторы JSON и SQL.
 */
import { useCallback } from 'react';
import { useTokens } from '../../../theme/tokens';
import type { ThemeMode } from '../../../theme/tokens';

/* ---------- цвета ---------- */

/** Цвета потоков (f1…f8) и категорий блоков из прежней лаборатории: главы задают их как `var(--f3)`. */
const LAB_COLORS: Record<ThemeMode, Record<string, string>> = {
  light: {
    f1: '#2f6fd0',
    f2: '#7a55c8',
    f3: '#c4621c',
    f4: '#267758',
    f5: '#c03f86',
    f6: '#1a8a9c',
    f7: '#a8850a',
    f8: '#6b7787',
    'c-edge': '#1f7f74',
    'c-svc': '#3b62b5',
    'c-db': '#a8660f',
    'c-cache': '#b54961',
    'c-async': '#715394',
  },
  dark: {
    f1: '#6e9cff',
    f2: '#a98bfa',
    f3: '#ff9a4d',
    f4: '#3fd18f',
    f5: '#f472b6',
    f6: '#22d3ee',
    f7: '#facc15',
    f8: '#94a3b8',
    'c-edge': '#5fc9bb',
    'c-svc': '#8fa8f0',
    'c-db': '#eead61',
    'c-cache': '#f1a2b4',
    'c-async': '#b9a5d8',
  },
};

/** CSS-переменные палитры для корня главы: тогда `var(--f3)` из данных главы работает в любом стиле и в SVG. */
export const labCssVars = (mode: ThemeMode) =>
  Object.fromEntries(Object.entries(LAB_COLORS[mode]).map(([k, v]) => ['--' + k, v]));

/** Цвет метода в бейдже ручки. */
const METHOD: Record<string, string> = {
  GET: 'f1',
  POST: 'f4',
  PUT: 'c-db',
  PATCH: 'f2',
  WS: 'f6',
  RPC: 'f6',
  SMTP: 'f5',
  SUB: 'f5',
};

/**
 * Палитра лаборатории под текущую тему. `color('var(--f3)')` превращает цвет из данных главы в настоящий;
 * незнакомое значение возвращается как есть (вдруг глава задала обычный hex).
 */
export const useLabColors = () => {
  const { mode, c } = useTokens();
  const p = LAB_COLORS[mode];
  const color = (v: string | undefined) => {
    if (!v) return c.textSubtle;
    const m = /^var\(--([\w-]+)\)$/.exec(v.trim());
    return m ? p[m[1]] || v : v;
  };
  return {
    p,
    db: p['c-db'],
    color,
    method: (m: string) => (m === 'DELETE' ? c.danger : METHOD[m] ? p[METHOD[m]] : null),
  };
};

/* ---------- переход к карточке ---------- */

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Прокрутить к элементу и коротко подсветить его рамкой. Элемент может лежать в закрытой вкладке: open()
 * сначала открывает её, а прокрутка ждёт, пока React дорисует.
 */
export const useJump = () => {
  const { c } = useTokens();
  return useCallback(
    (id: string, opts: { open?: () => void; block?: ScrollLogicalPosition } = {}) => {
      opts.open?.();
      const run = () => {
        const el = document.getElementById(id);
        if (!el) return;
        el.scrollIntoView?.({
          behavior: reduceMotion() ? 'auto' : 'smooth',
          block: opts.block || 'center',
        });
        el.animate?.(
          [
            { boxShadow: `0 0 0 3px ${c.accent}` },
            { boxShadow: `0 0 0 3px ${c.accent}`, offset: 0.4 },
            { boxShadow: '0 0 0 0 transparent' },
          ],
          { duration: 1200, easing: 'ease-out' },
        );
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else run();
    },
    [c.accent],
  );
};

/** id для DOM из имени таблицы или ручки: пробелы и запятые в id неудобны. */
export const domId = (prefix: string, name: string) => `${prefix}-${name.replace(/[^\w-]+/g, '_')}`;

export type Tok = [string, string | null];

/** Токены JSON: ключи, строки, числа и литералы. Остальное (скобки, пробелы) без цвета. */
export const jsonTokens = (src: string): Tok[] => {
  const out: Tok[] = [];
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)\b/g;
  let last = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m.index > last) out.push([src.slice(last, m.index), null]);
    if (m[1]) {
      out.push([m[1], m[2] ? 'key' : 'str']);
      if (m[2]) out.push([m[2], null]);
    } else out.push([m[3], 'num']);
    last = re.lastIndex;
  }
  if (last < src.length) out.push([src.slice(last), null]);
  return out;
};

const SQL_KW =
  /\b(BEGIN|COMMIT|ROLLBACK|WITH CLUSTERING ORDER BY|WITH|AS|RETURNING|UPDATE|SET|WHERE|AND|OR|NOT|INSERT INTO|VALUES|IN|SELECT|FROM|JOIN|ON CONFLICT|DO NOTHING|DO UPDATE|DELETE|BATCH|APPLY|LIMIT|ORDER BY|GROUP BY|CREATE TABLE|CREATE INDEX|PRIMARY KEY|IF NOT EXISTS|FOR UPDATE)\b/g;

/** Токены SQL: комментарии целиком, строки в кавычках и ключевые слова (вне комментариев). */
export const sqlTokens = (src: string): Tok[] => {
  const out: Tok[] = [];
  const kw = (s: string) => {
    let last = 0;
    SQL_KW.lastIndex = 0;
    for (let m = SQL_KW.exec(s); m; m = SQL_KW.exec(s)) {
      if (m.index > last) out.push([s.slice(last, m.index), null]);
      out.push([m[1], 'key']);
      last = SQL_KW.lastIndex;
    }
    if (last < s.length) out.push([s.slice(last), null]);
  };
  const re = /(--[^\n]*)|('(?:[^'\n]|'')*')/g;
  let last = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m.index > last) kw(src.slice(last, m.index));
    out.push([m[0], m[1] ? 'comment' : 'str']);
    last = re.lastIndex;
  }
  if (last < src.length) kw(src.slice(last));
  return out;
};
