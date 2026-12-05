import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PythonRequest, SqlRequest, WorkerResponse } from './protocol';
import { CASE_TIMEOUT_MS, RunnerUnavailableError, WorkerRunner } from './runner';
import type { PracticeTask, SqlTask } from './task';

const task: PracticeTask = {
  entry: 'f',
  starter: 'def f(x):\n    pass\n',
  compare: 'exact',
  cases: [
    { args: [1], expected: 2, example: true },
    { args: [2], expected: 4 },
    { args: [3], expected: 6 },
  ],
};

type Handler = (msg: PythonRequest, reply: (r: WorkerResponse) => void) => void;

/** Поддельный Worker: отвечает тем, что скажет тест, асинхронно, как настоящий. */
class FakeWorker {
  static handler: Handler = () => {};
  static instances: FakeWorker[] = [];
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  sent: PythonRequest[] = [];
  constructor() {
    FakeWorker.instances.push(this);
  }
  postMessage(msg: PythonRequest) {
    this.sent.push(msg);
    FakeWorker.handler(msg, (r) => queueMicrotask(() => !this.terminated && this.onmessage?.({ data: r } as MessageEvent<WorkerResponse>)));
  }
  terminate() {
    this.terminated = true;
  }
}

const ok = (got: string) => ({ ok: true, got, error: null, stdout: '', ms: 1 });
const newRunner = () => new WorkerRunner('python', () => new FakeWorker() as unknown as Worker);

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WorkerRunner (Python)', () => {
  it('loads Python once and reports every case', async () => {
    FakeWorker.handler = (msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      reply({ type: 'loaded', id: msg.id, ok: true, error: null, stdout: 'hi\n' });
      msg.cases.forEach((c, i) =>
        reply({ type: 'case', id: msg.id, index: c.index, result: i === 1 ? { ok: false, got: '5', error: null, stdout: '', ms: 2 } : ok(String(c.expected)) }),
      );
      reply({ type: 'done', id: msg.id });
    };
    const runner = newRunner();
    const progress = vi.fn();
    const outcome = await runner.run(task, 'code', 'all', progress);
    expect(outcome).toMatchObject({ kind: 'all', passed: 2, total: 3, stdout: 'hi\n' });
    expect(outcome.results.map((r) => r.status)).toEqual(['pass', 'fail', 'pass']);
    expect(progress).toHaveBeenCalledTimes(3);
    expect(runner.getSnapshot().status).toBe('ready');

    const examples = await runner.run(task, 'code', 'examples');
    expect(examples.total).toBe(1);
    // тот же Worker: Python не грузится заново
    expect(FakeWorker.instances).toHaveLength(1);
    const run = FakeWorker.instances[0].sent.at(-1) as Extract<PythonRequest, { type: 'run' }>;
    expect(run.indexURL).toMatch(/\/assets\/pyodide-[\d.]+\/$/);
  });

  it('reports a load error when the code does not run', async () => {
    FakeWorker.handler = (msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      reply({ type: 'loaded', id: msg.id, ok: false, error: 'SyntaxError: invalid syntax', stdout: '' });
      reply({ type: 'done', id: msg.id });
    };
    const outcome = await newRunner().run(task, 'def', 'all');
    expect(outcome.loadError).toContain('SyntaxError');
    expect(outcome.passed).toBe(0);
    expect(outcome.results).toEqual([]);
  });

  it('kills a hung case by timeout and restarts Python next time', async () => {
    vi.useFakeTimers();
    FakeWorker.handler = (msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      reply({ type: 'loaded', id: msg.id, ok: true, error: null, stdout: '' });
      reply({ type: 'case', id: msg.id, index: 0, result: ok('2') });
      // второй тест зависает: ответа нет
    };
    const runner = newRunner();
    const pending = runner.run(task, 'while True: pass', 'all');
    await vi.advanceTimersByTimeAsync(CASE_TIMEOUT_MS + 10);
    const outcome = await pending;
    expect(outcome.results.map((r) => r.status)).toEqual(['pass', 'timeout', 'skipped']);
    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(runner.getSnapshot().status).toBe('idle');

    // следующий запуск поднимает новый Worker
    const next = runner.run(task, 'x', 'examples');
    await vi.advanceTimersByTimeAsync(CASE_TIMEOUT_MS + 10);
    await next;
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('stops a run on request and keeps finished cases', async () => {
    FakeWorker.handler = (msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      reply({ type: 'loaded', id: msg.id, ok: true, error: null, stdout: '' });
      reply({ type: 'case', id: msg.id, index: 0, result: ok('2') });
    };
    const runner = newRunner();
    const pending = runner.run(task, 'slow', 'all', () => runner.stop());
    const outcome = await pending;
    expect(outcome.stopped).toBe(true);
    expect(outcome.results.map((r) => r.status)).toEqual(['pass', 'skipped', 'skipped']);
  });

  it('fails clearly when Python cannot load and allows a retry', async () => {
    FakeWorker.handler = (msg, reply) => {
      if (msg.type === 'init') reply({ type: 'fatal', error: 'network error' });
    };
    const runner = newRunner();
    await expect(runner.run(task, 'x', 'all')).rejects.toBeInstanceOf(RunnerUnavailableError);
    expect(runner.getSnapshot()).toEqual({ status: 'failed', error: 'Не удалось загрузить Python: network error' });

    FakeWorker.handler = (msg, reply) => {
      if (msg.type === 'init') reply({ type: 'ready' });
    };
    await runner.warmUp();
    expect(runner.getSnapshot().status).toBe('ready');
  });
});

describe('WorkerRunner (SQL)', () => {
  const sqlTask: SqlTask = {
    lang: 'sql',
    schema: 'CREATE TABLE t (x int);',
    columns: ['x'],
    starter: 'SELECT x FROM t;',
    compare: 'ordered',
    cases: [
      { setup: 'INSERT INTO t VALUES (1);', expected: [[1]], example: true },
      { expected: [] },
    ],
  };
  type SqlHandler = (msg: SqlRequest, reply: (r: WorkerResponse) => void) => void;
  const useSql = (handler: SqlHandler) => {
    FakeWorker.handler = handler as unknown as Handler;
  };
  const sqlRunner = () => new WorkerRunner('sql', () => new FakeWorker() as unknown as Worker);
  const table = { columns: ['x'], rows: [['1']], total: 1 };

  it('sends schema, width and data, and keeps tables and diffs of each case', async () => {
    useSql((msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      if (msg.type !== 'run') return;
      reply({ type: 'loaded', id: msg.id, ok: true, error: null, stdout: '' });
      reply({ type: 'case', id: msg.id, index: 0, result: { ok: true, got: null, error: null, stdout: '', ms: 1, table } });
      reply({
        type: 'case',
        id: msg.id,
        index: 1,
        result: { ok: false, got: null, error: null, stdout: '', ms: 1, table, missing: [], extra: [0], input: [{ name: 't', ...table }] },
      });
      reply({ type: 'done', id: msg.id });
    });
    const outcome = await sqlRunner().run(sqlTask, 'SELECT x FROM t', 'all');
    expect(outcome.results.map((r) => r.status)).toEqual(['pass', 'fail']);
    expect(outcome.results[1]).toMatchObject({ table, extra: [0], input: [{ name: 't' }] });
    const run = FakeWorker.instances[0].sent.at(-1) as unknown as Extract<SqlRequest, { type: 'run' }>;
    expect(run).toMatchObject({ schema: sqlTask.schema, width: 1, compare: 'ordered' });
    expect(run.cases).toEqual([
      { index: 0, setup: 'INSERT INTO t VALUES (1);', expected: [[1]] },
      { index: 1, setup: undefined, expected: [] },
    ]);
  });

  it('turns a syntax error into a load error instead of a failed case', async () => {
    useSql((msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      if (msg.type !== 'run') return;
      reply({ type: 'loaded', id: msg.id, ok: true, error: null, stdout: '' });
      reply({ type: 'case', id: msg.id, index: 0, result: { ok: false, got: null, error: 'syntax error at or near "FORM"', stdout: '', ms: 0, fatal: true } });
      reply({ type: 'done', id: msg.id });
    });
    const outcome = await sqlRunner().run(sqlTask, 'SELECT x FORM t', 'all');
    expect(outcome).toMatchObject({ loadError: 'syntax error at or near "FORM"', passed: 0, total: 2, results: [] });
  });

  it('loads example data for the preview and names PostgreSQL in errors', async () => {
    useSql((msg, reply) => {
      if (msg.type === 'init') return reply({ type: 'ready' });
      if (msg.type === 'preview') reply({ type: 'preview', id: msg.id, tables: [{ name: 't', ...table }], error: null });
    });
    expect(await sqlRunner().preview(sqlTask.schema, 'INSERT INTO t VALUES (1);')).toEqual([{ name: 't', ...table }]);

    useSql((msg, reply) => {
      if (msg.type === 'init') reply({ type: 'fatal', error: 'wasm' });
    });
    const failing = sqlRunner();
    expect(await failing.preview(sqlTask.schema)).toEqual([]);
    expect(failing.getSnapshot().error).toBe('Не удалось загрузить PostgreSQL: wasm');
  });
});
