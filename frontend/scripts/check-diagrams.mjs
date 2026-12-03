// Проверка схем Mermaid в content/questions/**/*.yaml: каждая схема должна разбираться парсером
// той же версии mermaid, что рисует их на сайте. Без аргументов проверяет все вопросы,
// с аргументами — только переданные YAML-файлы.
//
//   node scripts/check-diagrams.mjs
//   node scripts/check-diagrams.mjs ../content/questions/python/python-gil.yaml
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { parse as parseYaml } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const questionsDir = join(root, 'content', 'questions');

// Mermaid обращается к DOM (DOMPurify) даже при разборе: даём ему окно jsdom.
const { window } = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = window.document;
const { default: mermaid } = await import('mermaid');
mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });

// Разборчивость на колонке ~800px: длинные цепочки в строку сжимаются до нечитаемого шрифта.
const MAX_LABEL_LINE = 40;

const listAll = () =>
  readdirSync(questionsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) =>
      readdirSync(join(questionsDir, d.name))
        .filter((f) => f.endsWith('.yaml'))
        .map((f) => join(questionsDir, d.name, f)),
    )
    .sort();

const files = process.argv.length > 2 ? process.argv.slice(2).map((p) => resolve(p)) : listAll();
const errors = [];
let diagrams = 0;

for (const file of files) {
  const rel = relative(root, file);
  let doc;
  try {
    doc = parseYaml(readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${rel}: YAML: ${e.message.split('\n')[0]}`);
    continue;
  }
  for (const part of ['question', 'answer']) {
    (doc?.[part] ?? []).forEach((block, i) => {
      if (typeof block?.diagram !== 'string') return;
      diagrams += 1;
      const where = `${rel}: ${part}[${i}]`;
      const code = block.diagram.trim();
      // Метки узлов в кавычках: длинная строка без <br/> растягивает схему
      for (const m of code.matchAll(/"([^"]*)"/g)) {
        const longest = Math.max(...m[1].split(/<br\s*\/?>/).map((s) => s.length));
        if (longest > MAX_LABEL_LINE) {
          errors.push(`${where}: строка подписи длиннее ${MAX_LABEL_LINE} символов, перенесите через <br/>: "${m[1].slice(0, 60)}…"`);
        }
      }
      block.__check = mermaid.parse(code).catch((e) => {
        errors.push(`${where}: ${String(e.message ?? e).split('\n').slice(0, 4).join(' | ')}`);
      });
    });
    for (const block of doc?.[part] ?? []) if (block?.__check) await block.__check;
  }
}

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\nсхем: ${diagrams}, ошибок: ${errors.length}`);
  process.exit(1);
}
console.log(`схем: ${diagrams}, файлов: ${files.length}, ошибок нет`);
