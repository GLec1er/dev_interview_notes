// Прогон SQL-задач (practice, lang: sql) на PGlite той же версии, что работает в браузере,
// и тем же харнессом (src/components/practice/sqlHarness.ts — node снимает типы сам).
// Вызывает app/content/practice.py (import_content --run-practice): на stdin — JSON-список
// прогонов {schema, code, compare, width, cases: [{setup, expected}]}, на stdout — список
// результатов тестов для каждого прогона.
import { PGlite } from '@electric-sql/pglite';
import { rawParsers, runSqlCase } from '../src/components/practice/sqlHarness.ts';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const runs = JSON.parse(Buffer.concat(chunks).toString('utf8'));

const db = await PGlite.create();
const parsers = await rawParsers(db);
const report = [];
for (const run of runs) {
  const results = [];
  for (const c of run.cases) {
    const r = await runSqlCase(db, parsers, { ...run, setup: c.setup, expected: c.expected });
    results.push({ ok: r.ok, error: r.error, note: r.note ?? null, rows: r.table?.rows ?? null, ms: r.ms });
  }
  report.push(results);
}
await db.close();
process.stdout.write(`${JSON.stringify(report)}\n`);
