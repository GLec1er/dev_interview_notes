/**
 * PostgreSQL в Web Worker: PGlite (Postgres, собранный в WebAssembly) поднимается один раз,
 * перед каждым тестом база пересоздаётся из схемы и данных теста. Проверку делает sqlHarness —
 * тот же код, что проверяет SQL-задачи в CI. Зависший запрос главный поток останавливает
 * через worker.terminate(), поэтому здесь тайм-аутов нет.
 */
import { PGlite } from '@electric-sql/pglite';
import { rawParsers, resetDb, runSqlCase, snapshotTables, type SqlDb } from './sqlHarness';
import type { SqlRequest, WorkerResponse } from './protocol';

// Типы WebWorker конфликтуют с DOM в одном tsconfig: описываем только то, что используем
const ctx = self as unknown as {
  postMessage: (msg: WorkerResponse) => void;
  onmessage: ((event: MessageEvent<SqlRequest>) => void) | null;
};

interface Db {
  pg: SqlDb;
  parsers: Awaited<ReturnType<typeof rawParsers>>;
}

let database: Promise<Db> | null = null;

const boot = () => {
  database ??= PGlite.create().then(async (pg) => ({ pg, parsers: await rawParsers(pg) }));
  return database;
};

const post = (msg: WorkerResponse) => ctx.postMessage(msg);
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

// Сообщения обрабатываем строго по одному: PGlite и пересоздание схемы не терпят чередования
let queue = Promise.resolve();

const handle = async (msg: SqlRequest) => {
  let db: Db;
  try {
    db = await boot();
  } catch (err) {
    database = null;
    post({ type: 'fatal', error: message(err) });
    return;
  }
  if (msg.type === 'init') {
    post({ type: 'ready' });
    return;
  }
  if (msg.type === 'preview') {
    try {
      await resetDb(db.pg);
      await db.pg.exec(`${msg.schema}\n${msg.setup ?? ''}`);
      post({ type: 'preview', id: msg.id, tables: await snapshotTables(db.pg, db.parsers), error: null });
    } catch (err) {
      post({ type: 'preview', id: msg.id, tables: [], error: message(err) });
    }
    return;
  }
  post({ type: 'loaded', id: msg.id, ok: true, error: null, stdout: '' });
  for (const c of msg.cases) {
    const r = await runSqlCase(db.pg, db.parsers, { ...msg, setup: c.setup, expected: c.expected, withInput: true });
    post({ type: 'case', id: msg.id, index: c.index, result: { ...r, got: null, stdout: '' } });
    // синтаксис и несуществующие колонки от данных не зависят: остальные тесты упадут так же
    if (r.fatal) break;
  }
  post({ type: 'done', id: msg.id });
};

ctx.onmessage = (event: MessageEvent<SqlRequest>) => {
  queue = queue.then(() => handle(event.data));
};
