// Codemod: главы и логотипы iframe-версии (public/sd-lab) → ES-модули в src/sdLab. Запуск из frontend/:
//   node scripts/sd-lab-port.mjs
// Перевод механический: тело главы не меняется, меняются только обёртка IIFE и `g.LAB = {`.
// Пока живы обе версии, правки глав вносятся в public/sd-lab, а TS-копии пересобираются этим скриптом.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = 'public/sd-lab';
const OUT = 'src/sdLab';

const fail = (file, what) => {
  throw new Error(`${file}: ${what} — глава не по шаблону, переведи её руками`);
};
const replaceOnce = (text, from, to, file) => {
  const parts = text.split(from);
  if (parts.length !== 2) fail(file, `ожидалось ровно одно «${from}», найдено ${parts.length - 1}`);
  return parts.join(to);
};

// Главы: (function (g) { … g.LAB = { … }; })(typeof window !== 'undefined' ? window : globalThis);
mkdirSync(join(OUT, 'chapters'), { recursive: true });
const dirs = readdirSync(SRC)
  .filter((d) => /^ch\d+$/.test(d))
  .sort((a, b) => a.slice(2) - b.slice(2));
for (const d of dirs) {
  const file = join(SRC, d, `${d}.js`);
  let s = readFileSync(file, 'utf8');
  s = replaceOnce(s, '(function (g) {', 'export default function chapter(g: ChapterScope): Lab {', file);
  s = replaceOnce(s, '\n  g.LAB = {', '\n  return {', file);
  s = replaceOnce(s, "\n})(typeof window !== 'undefined' ? window : globalThis);", '\n}', file);
  // Других глобальных у глав нет: только g.LabKit и g.LAB (ссылка на себя внутри функций summary/estimate).
  const globals = s.match(/\bwindow\.\w+|\bLabEngine\b|\bglobalThis\b|\bg\.(?!LabKit\b|LAB\b)\w+/g);
  if (globals) fail(file, `глобальные, которых нет в ChapterScope: ${[...new Set(globals)].join(', ')}`);
  const head = [
    '// @ts-nocheck — типизация глав будет постепенной: 23 файла по ~600 строк данных с функциями руками не типизируем.',
    `// Сгенерировано из public/sd-lab/${d}/${d}.js скриптом scripts/sd-lab-port.mjs; правь исходник и перезапусти скрипт.`,
    "import type { ChapterScope, Lab } from '../types';",
    '',
  ].join('\n');
  writeFileSync(join(OUT, 'chapters', `${d}.ts`), head + s);
}

// Логотипы: window.LOGOS = { … };
{
  const file = join(SRC, 'lab', 'logos.js');
  let s = readFileSync(file, 'utf8');
  s = replaceOnce(s, 'window.LOGOS = {', 'export const LOGOS: Record<string, Logo> = {', file);
  const head = [
    `// Сгенерировано из ${file} скриптом scripts/sd-lab-port.mjs.`,
    '/** Логотип блока: путь SVG (viewBox 0 0 24 24) и цвет заливки. */',
    'export interface Logo {',
    '  color: string;',
    '  d: string;',
    '}',
    '',
  ].join('\n');
  writeFileSync(join(OUT, 'logos.ts'), head + s);
}
console.log(`главы: ${dirs.length}, логотипы: 1`);
