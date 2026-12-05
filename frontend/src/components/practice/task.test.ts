import { describe, expect, it } from 'vitest';
import type { ContentBlock } from '../../types';
import { callText, casesFor, codeReviewContext, findPracticeTask, pyFromJson, pyValue, testsScore } from './task';

const blocks: ContentBlock[] = [
  { type: 'paragraph', data: { text: 'Условие' } },
  {
    type: 'practice',
    data: {
      lang: 'python',
      entry: 'two_sum',
      starter: 'def two_sum(nums, target):\n    pass\n',
      cases: [
        { args: [[2, 7, 11, 15], 9], expected: [0, 1], example: true },
        { args: [[3, 3], 6], expected: [0, 1] },
      ],
    },
  },
];

describe('practice task', () => {
  it('finds the practice block and defaults compare to exact', () => {
    const task = findPracticeTask(blocks)!;
    expect(task).toMatchObject({ lang: 'python', entry: 'two_sum', compare: 'exact' });
    expect(findPracticeTask([blocks[0]])).toBeNull();
    expect(findPracticeTask([{ type: 'practice', data: { entry: 'f', starter: 'def f(): pass', cases: [] } }])).toBeNull();
  });

  it('reads an SQL task: schema, columns, unordered by default', () => {
    const sql: ContentBlock = {
      type: 'practice',
      data: {
        lang: 'sql',
        schema_sql: 'CREATE TABLE t (x int);',
        columns: ['x'],
        starter: 'SELECT x FROM t;',
        cases: [{ setup: 'INSERT INTO t VALUES (1);', expected: [[1]], example: true }, { expected: [] }],
      },
    };
    expect(findPracticeTask([sql])).toEqual({
      lang: 'sql',
      schema: 'CREATE TABLE t (x int);',
      columns: ['x'],
      starter: 'SELECT x FROM t;',
      compare: 'unordered',
      cases: sql.data!.cases,
    });
    expect(findPracticeTask([{ ...sql, data: { ...sql.data, columns: [] } }])).toBeNull();
    expect(codeReviewContext('SELECT 1', undefined, 'sql')).toBe('Запрос кандидата (тесты: код ещё не сдан):\n```sql\nSELECT 1\n```');
  });

  it('runs only examples on «Запустить» and all cases on «Проверить», keeping indexes', () => {
    const task = findPracticeTask(blocks)!;
    expect(casesFor(task, 'examples').map((c) => c.index)).toEqual([0]);
    expect(casesFor(task, 'all').map((c) => c.index)).toEqual([0, 1]);
  });

  it('formats values the Python way', () => {
    expect(pyValue([1, [true, null], { a: 'x' }])).toBe('[1, [True, None], {"a": "x"}]');
    expect(callText('two_sum', [[2, 7], 9])).toBe('two_sum([2, 7], 9)');
    expect(pyFromJson('[false, 2.5]')).toBe('[False, 2.5]');
    // не JSON (repr объекта) показывается как есть
    expect(pyFromJson('<Node object>')).toBe('<Node object>');
    expect(pyFromJson(null)).toBe('None');
  });

  it('scores tests as a share of 10', () => {
    expect(testsScore(5, 5)).toBe(10);
    expect(testsScore(4, 5)).toBe(8);
    expect(testsScore(2, 3)).toBe(7);
    expect(testsScore(0, 0)).toBe(0);
  });

  it('builds AI review context from the code and the submission', () => {
    expect(codeReviewContext('  ', undefined)).toBeUndefined();
    const ctx = codeReviewContext('def f():\n    return 1', { kind: 'all', results: [], passed: 3, total: 5 })!;
    expect(ctx).toContain('тесты: пройдено 3 из 5');
    expect(ctx).toContain('```python\ndef f():');
    expect(codeReviewContext('x = 1', undefined)).toContain('код ещё не сдан');
    expect(codeReviewContext('x'.repeat(3000), undefined)).toContain('код обрезан');
  });
});
