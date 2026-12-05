/**
 * Проверка SQL-задач на PGlite (PostgreSQL в WebAssembly). Один и тот же код работает
 * в Web Worker в браузере и в проверке контента в CI (frontend/scripts/check-sql-practice.mjs),
 * поэтому файл без импортов и только со стираемым TypeScript: node запускает его как есть.
 *
 * Значения результата берутся в текстовом виде PostgreSQL ('t', '10.50', '2024-01-05') —
 * так сравнение не зависит от того, как драйвер переводит типы в JS.
 */

/** Ячейка ожидаемой строки из YAML: текст, число, true/false или null. */
export type SqlCell = string | number | boolean | null;
export type SqlCompare = 'unordered' | 'ordered';

/** Таблица в текстовом виде PostgreSQL: результат запроса или данные теста. */
export interface SqlTable {
  name?: string;
  columns: string[];
  rows: (string | null)[][];
  /** Сколько строк всего: в rows не больше MAX_ROWS. */
  total: number;
}

export interface SqlCaseInput {
  schema: string;
  setup?: string;
  code: string;
  expected: SqlCell[][];
  compare: SqlCompare;
  /** Сколько колонок ждёт задача. */
  width: number;
  /** Снять данные таблиц до запроса — показать их, если тест упал. */
  withInput?: boolean;
}

export interface SqlCaseResult {
  ok: boolean;
  table: SqlTable | null;
  error: string | null;
  /** Ошибка не зависит от данных (синтаксис, нет такой таблицы или колонки): другие тесты упадут так же. */
  fatal?: boolean;
  /** Почему строки не сошлись, если дело не в самих строках (число колонок). */
  note?: string;
  /** Номера ожидаемых строк, которых нет в результате. */
  missing?: number[];
  /** Номера строк результата, которых нет в ожидаемом. */
  extra?: number[];
  input?: SqlTable[];
  ms: number;
}

interface Field {
  name: string;
  dataTypeID: number;
}

interface Results {
  fields: Field[];
  rows: unknown[];
}

type Parsers = Record<number, (value: string) => unknown>;

/** То, что нужно от PGlite: exec нескольких команд с опциями разбора. */
export interface SqlDb {
  exec(sql: string, options?: { rowMode?: 'array'; parsers?: Parsers }): Promise<Results[]>;
}

/** Больше строк в результат не кладём: столько не прочитать, а сообщение в Worker растёт. */
export const MAX_ROWS = 200;

const BOOL = 16;
// int8, int2, int4, oid, float4, float8, money, numeric
const NUMERIC = new Set([20, 21, 23, 26, 700, 701, 790, 1700]);

/** Разборщики «как есть» для всех типов базы: значения остаются текстом PostgreSQL. */
export async function rawParsers(db: SqlDb): Promise<Parsers> {
  const [types] = await db.exec('SELECT oid FROM pg_type', { rowMode: 'array', parsers: { 26: (v: string) => v } });
  const parsers: Parsers = {};
  const keep = (v: string) => v;
  for (const [oid] of types.rows as [string][]) parsers[Number(oid)] = keep;
  return parsers;
}

/** Чистая база перед тестом: незакрытая транзакция, настройки сессии и таблицы прошлого запуска уходят. */
export async function resetDb(db: SqlDb) {
  await db.exec('ROLLBACK');
  await db.exec('DISCARD ALL');
  await db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
}

interface PgError {
  message?: string;
  code?: string;
  position?: string | number;
  detail?: string;
  hint?: string;
}

/** Ошибка PostgreSQL с указателем на место в коде: «строка 2: …» и «^» под символом. */
export function formatError(err: unknown, code: string): string {
  const e = (err ?? {}) as PgError;
  const lines = [e.message || String(err)];
  const pos = Number(e.position);
  if (Number.isInteger(pos) && pos > 0 && pos <= code.length + 1) {
    const before = code.slice(0, pos - 1).split('\n');
    const lineNo = before.length;
    const col = before[lineNo - 1].length;
    const text = code.split('\n')[lineNo - 1] ?? '';
    const prefix = `строка ${lineNo}: `;
    lines.push(`${prefix}${text}`, `${' '.repeat(prefix.length + col)}^`);
  }
  if (e.detail) lines.push(`Подробности: ${e.detail}`);
  if (e.hint) lines.push(`Подсказка: ${e.hint}`);
  return lines.join('\n');
}

/** Класс SQLSTATE 42 — синтаксис и обращения к несуществующему: от данных теста не зависит. */
const isFatal = (err: unknown) => String((err as PgError | null)?.code ?? '').startsWith('42');

export function cellEquals(expected: SqlCell, actual: string | null, typeId: number): boolean {
  if (expected === null || actual === null) return expected === actual;
  if (typeof expected === 'boolean') return typeId === BOOL && actual === (expected ? 't' : 'f');
  if (typeof expected === 'number' || NUMERIC.has(typeId)) {
    const a = Number(actual);
    const e = Number(expected);
    if (actual.trim() !== '' && String(expected).trim() !== '' && Number.isFinite(a) && Number.isFinite(e)) {
      // ROUND(x, 2) даёт '10.50', в YAML пишут 10.5; AVG — много знаков после запятой
      return Math.abs(a - e) <= 1e-6 * Math.max(1, Math.abs(e));
    }
  }
  return actual === String(expected);
}

const rowEquals = (expected: SqlCell[] | undefined, actual: (string | null)[] | undefined, types: number[]) =>
  expected !== undefined && actual !== undefined && expected.length === actual.length && expected.every((cell, i) => cellEquals(cell, actual[i], types[i]));

export interface RowsDiff {
  ok: boolean;
  missing: number[];
  extra: number[];
  /** Строки те же, не совпал только порядок (compare: ordered). */
  orderOnly?: boolean;
}

/** Строки как мультимножества: каких ожидаемых нет в результате и какие в результате лишние. */
function multisetDiff(expected: SqlCell[][], actual: (string | null)[][], types: number[]) {
  const missing: number[] = [];
  const extra: number[] = [];
  const used = new Array<boolean>(actual.length).fill(false);
  expected.forEach((row, i) => {
    const j = actual.findIndex((got, k) => !used[k] && rowEquals(row, got, types));
    if (j === -1) missing.push(i);
    else used[j] = true;
  });
  used.forEach((u, j) => {
    if (!u) extra.push(j);
  });
  return { missing, extra };
}

/**
 * Сверка строк: unordered — как мультимножества (дубликаты считаются), ordered — ещё и по позициям.
 * Если в ordered не сошёлся состав строк, подсвечиваем состав; если только порядок — позиции.
 */
export function compareRows(expected: SqlCell[][], actual: (string | null)[][], types: number[], compare: SqlCompare): RowsDiff {
  const { missing, extra } = multisetDiff(expected, actual, types);
  if (missing.length > 0 || extra.length > 0) return { ok: false, missing, extra };
  if (compare === 'unordered') return { ok: true, missing, extra };
  const misplaced = expected.map((_, i) => i).filter((i) => !rowEquals(expected[i], actual[i], types));
  return misplaced.length === 0 ? { ok: true, missing, extra } : { ok: false, missing: misplaced, extra: misplaced, orderOnly: true };
}

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

const toTable = (result: Results, name?: string): SqlTable => ({
  ...(name ? { name } : {}),
  columns: result.fields.map((f) => f.name),
  rows: (result.rows as (string | null)[][]).slice(0, MAX_ROWS),
  total: result.rows.length,
});

/** Данные всех таблиц схемы public в порядке создания. */
export async function snapshotTables(db: SqlDb, parsers: Parsers): Promise<SqlTable[]> {
  const [list] = await db.exec(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition ORDER BY c.oid`,
    { rowMode: 'array', parsers },
  );
  const tables: SqlTable[] = [];
  for (const [name] of list.rows as [string][]) {
    const [rows] = await db.exec(`SELECT * FROM public.${quoteIdent(name)} LIMIT ${MAX_ROWS + 1}`, { rowMode: 'array', parsers });
    tables.push(toTable(rows, name));
  }
  return tables;
}

/** Готовит базу теста (schema + setup) и выполняет код кандидата. */
export async function runSqlCase(db: SqlDb, parsers: Parsers, input: SqlCaseInput): Promise<SqlCaseResult> {
  await resetDb(db);
  try {
    await db.exec(`${input.schema}\n${input.setup ?? ''}`);
  } catch (err) {
    return { ok: false, table: null, error: `Данные теста не загрузились — ошибка в задаче, а не в вашем коде:\n${formatError(err, '')}`, ms: 0 };
  }
  const tables = input.withInput ? await snapshotTables(db, parsers) : undefined;
  const withTables = (r: SqlCaseResult): SqlCaseResult => (tables && !r.ok ? { ...r, input: tables } : r);
  if (!input.code.trim()) return withTables({ ok: false, table: null, error: 'Пустой запрос', fatal: true, ms: 0 });

  const started = performance.now();
  let results: Results[];
  try {
    results = await db.exec(input.code, { rowMode: 'array', parsers });
  } catch (err) {
    const ms = Math.round(performance.now() - started);
    return withTables({ ok: false, table: null, error: formatError(err, input.code), ...(isFatal(err) ? { fatal: true } : {}), ms });
  }
  const ms = Math.round(performance.now() - started);
  const last = [...results].reverse().find((r) => r.fields.length > 0);
  if (!last) {
    return withTables({ ok: false, table: null, error: 'Запрос не вернул таблицу: последней командой должен быть SELECT', fatal: true, ms });
  }
  const table = toTable(last);
  if (last.fields.length !== input.width) {
    return withTables({ ok: false, table, error: null, note: `В результате колонок: ${last.fields.length}, а нужно ${input.width}`, ms });
  }
  const diff = compareRows(input.expected, last.rows as (string | null)[][], last.fields.map((f) => f.dataTypeID), input.compare);
  return withTables({
    ok: diff.ok,
    table,
    error: null,
    ...(diff.ok ? {} : { missing: diff.missing, extra: diff.extra }),
    ...(diff.orderOnly ? { note: 'Строки те же, но порядок другой — проверьте ORDER BY' } : {}),
    ms,
  });
}
