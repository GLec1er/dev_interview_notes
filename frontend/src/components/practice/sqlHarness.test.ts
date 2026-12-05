// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cellEquals, compareRows, formatError, MAX_ROWS, rawParsers, runSqlCase, type SqlCaseInput } from './sqlHarness';

describe('SQL comparison', () => {
  it('compares cells in PostgreSQL text form', () => {
    // numeric: '10.50' == 10.5, '0.3333…' ≈ 0.333333333
    expect(cellEquals(10.5, '10.50', 1700)).toBe(true);
    expect(cellEquals(0.333333333, '0.33333333333333333333', 1700)).toBe(true);
    expect(cellEquals('10.5', '10.50', 1700)).toBe(true);
    expect(cellEquals(10.5, '10.51', 1700)).toBe(false);
    // bool только у bool-колонки: текст 't' не равен true
    expect(cellEquals(true, 't', 16)).toBe(true);
    expect(cellEquals(true, 't', 25)).toBe(false);
    expect(cellEquals(null, null, 23)).toBe(true);
    expect(cellEquals(null, '0', 23)).toBe(false);
    expect(cellEquals('2024-01-05', '2024-01-05', 1082)).toBe(true);
    expect(cellEquals(5, 'abc', 25)).toBe(false);
  });

  it('matches rows as multisets or by position and reports the difference', () => {
    const types = [23, 25];
    expect(compareRows([[1, 'a'], [2, 'b']], [['2', 'b'], ['1', 'a']], types, 'unordered').ok).toBe(true);
    // дубликаты считаются: две одинаковые строки не равны одной
    expect(compareRows([[1, 'a'], [1, 'a']], [['1', 'a'], ['2', 'b']], types, 'unordered')).toEqual({ ok: false, missing: [1], extra: [1] });
    // ordered: те же строки в другом порядке — подсвечены позиции и помечено, что дело в порядке
    expect(compareRows([[1, 'a'], [2, 'b']], [['2', 'b'], ['1', 'a']], types, 'ordered')).toEqual({ ok: false, missing: [0, 1], extra: [0, 1], orderOnly: true });
    expect(compareRows([[1, 'a'], [2, 'b'], [3, 'c']], [['1', 'a'], ['3', 'c'], ['2', 'b']], types, 'ordered')).toMatchObject({ missing: [1, 2], orderOnly: true });
    // не сошёлся состав — подсвечен состав, а не сдвинутые позиции
    expect(compareRows([[1, 'a'], [2, 'b']], [['2', 'b']], types, 'ordered')).toEqual({ ok: false, missing: [0], extra: [] });
    expect(compareRows([[1, 'a']], [['1', 'a'], ['2', 'b']], types, 'ordered')).toEqual({ ok: false, missing: [], extra: [1] });
  });

  it('points at the error position in the code', () => {
    // позиция 23 — «F» в «FORM» на третьей строке
    const text = formatError({ message: 'syntax error at or near "FORM"', position: '23' }, 'SELECT a\nFROM t\nWHERE FORM');
    expect(text.split('\n')).toEqual(['syntax error at or near "FORM"', 'строка 3: WHERE FORM', `${' '.repeat('строка 3: WHERE '.length)}^`]);
    expect(formatError({ message: 'boom', hint: 'try this' }, 'x')).toBe('boom\nПодсказка: try this');
  });
});

describe('runSqlCase on PGlite', () => {
  let db: PGlite;
  let parsers: Awaited<ReturnType<typeof rawParsers>>;
  const base: Omit<SqlCaseInput, 'code' | 'expected'> = {
    schema: 'CREATE TABLE emp (id int PRIMARY KEY, dept_id int, salary numeric);',
    setup: 'INSERT INTO emp VALUES (1, 10, 300), (2, 10, 200), (3, NULL, 100);',
    compare: 'unordered',
    width: 2,
  };

  beforeAll(async () => {
    db = await PGlite.create();
    parsers = await rawParsers(db);
  }, 60_000);
  afterAll(() => db?.close());

  it('passes a correct query and returns the table as text', async () => {
    const r = await runSqlCase(db, parsers, { ...base, code: 'SELECT dept_id, avg(salary) FROM emp GROUP BY dept_id', expected: [[10, 250], [null, 100]] });
    expect(r.ok).toBe(true);
    expect(r.table?.columns).toEqual(['dept_id', 'avg']);
    expect(r.table?.rows).toContainEqual(['10', '250.0000000000000000']);
  });

  it('marks missing and extra rows and keeps the test data for failures', async () => {
    const r = await runSqlCase(db, parsers, { ...base, code: 'SELECT id, salary FROM emp WHERE dept_id = 10 ORDER BY id', expected: [[1, 300], [3, 100]], withInput: true });
    // (3, 100) нет в результате, (2, 200) — лишняя
    expect(r).toMatchObject({ ok: false, missing: [1], extra: [1] });
    expect(r.input?.[0]).toMatchObject({ name: 'emp', columns: ['id', 'dept_id', 'salary'], total: 3 });
  });

  it('says when only the order of rows is wrong', async () => {
    const r = await runSqlCase(db, parsers, { ...base, compare: 'ordered', code: 'SELECT id, salary FROM emp ORDER BY id DESC', expected: [[1, 300], [2, 200], [3, 100]] });
    expect(r).toMatchObject({ ok: false, note: 'Строки те же, но порядок другой — проверьте ORDER BY', missing: [0, 2], extra: [0, 2] });
  });

  it('reports the wrong number of columns', async () => {
    const r = await runSqlCase(db, parsers, { ...base, code: 'SELECT id FROM emp', expected: [] });
    expect(r).toMatchObject({ ok: false, note: 'В результате колонок: 1, а нужно 2', error: null });
  });

  it('flags data-independent errors as fatal and data errors as not', async () => {
    const syntax = await runSqlCase(db, parsers, { ...base, code: 'SELECT id, FROM emp', expected: [] });
    expect(syntax).toMatchObject({ ok: false, fatal: true });
    expect(syntax.error).toContain('syntax error');
    const unknown = await runSqlCase(db, parsers, { ...base, code: 'SELECT id, bonus FROM emp', expected: [] });
    expect(unknown.fatal).toBe(true);
    const division = await runSqlCase(db, parsers, { ...base, code: 'SELECT id, salary / (dept_id - 10) FROM emp', expected: [] });
    expect(division).toMatchObject({ ok: false, error: 'division by zero' });
    expect(division.fatal).toBeUndefined();
    const noTable = await runSqlCase(db, parsers, { ...base, code: 'CREATE TABLE x (a int)', expected: [] });
    expect(noTable).toMatchObject({ fatal: true, error: 'Запрос не вернул таблицу: последней командой должен быть SELECT' });
  });

  it('starts every case from a clean database', async () => {
    // транзакция без COMMIT, свои таблицы и настройки не переживают тест
    await runSqlCase(db, parsers, { ...base, code: "BEGIN; CREATE TABLE junk (a int); SET search_path = pg_catalog; SELECT 1, 2", expected: [] });
    const r = await runSqlCase(db, parsers, {
      ...base,
      code: "SELECT count(*), (SELECT count(*) FROM pg_tables WHERE tablename = 'junk') FROM emp",
      expected: [[3, 0]],
    });
    expect(r.ok).toBe(true);
  });

  it('caps the rows sent back but compares all of them', async () => {
    const r = await runSqlCase(db, parsers, { ...base, code: 'SELECT g, g FROM generate_series(1, 500) g', expected: [] });
    expect(r.table?.rows).toHaveLength(MAX_ROWS);
    expect(r.table?.total).toBe(500);
    expect(r.extra).toHaveLength(500);
  });
});
