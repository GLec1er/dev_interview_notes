import type { CaseResult, PracticeTask, RunKind, RunOutcome } from './task';
import { casesFor } from './task';
import type { WorkerRequest, WorkerResponse } from './protocol';

/**
 * Запуск Python в браузере: один Web Worker с Pyodide на вкладку.
 * Pyodide (~6 МБ) грузится при первом запуске и дальше берётся из кэша браузера.
 * Зависший код (бесконечный цикл, слишком медленное решение) останавливается
 * через terminate(): прервать Python внутри Worker без SharedArrayBuffer нельзя.
 */

export type RunnerStatus = 'idle' | 'loading' | 'ready' | 'running' | 'failed';

export interface RunnerSnapshot {
  status: RunnerStatus;
  error: string | null;
}

/** Медленная мобильная сеть: ~6 МБ при 1 Мбит/с — около минуты. */
export const LOAD_TIMEOUT_MS = 60_000;
/** Тест (и выполнение кода на верхнем уровне) дольше этого считается зависшим. */
export const CASE_TIMEOUT_MS = 4_000;

export class RunnerUnavailableError extends Error {}

type WorkerFactory = () => Worker;

const defaultFactory: WorkerFactory = () => new Worker(new URL('./pyodide.worker.ts', import.meta.url), { type: 'module' });

const indexURL = () => new URL(`${import.meta.env.BASE_URL}assets/pyodide-${__PYODIDE_VERSION__}/`, window.location.origin).href;

interface ActiveRun {
  id: number;
  kind: RunKind;
  order: number[];
  results: Map<number, CaseResult>;
  loadError?: string;
  stdout?: string;
  finish: (outcome: RunOutcome) => void;
  onProgress?: (outcome: RunOutcome) => void;
}

export class PythonRunner {
  private snapshot: RunnerSnapshot = { status: 'idle', error: null };
  private listeners = new Set<() => void>();
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private active: ActiveRun | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private readonly factory: WorkerFactory;

  constructor(factory: WorkerFactory = defaultFactory) {
    this.factory = factory;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.snapshot;

  private set(status: RunnerStatus, error: string | null = null) {
    if (this.snapshot.status === status && this.snapshot.error === error) return;
    this.snapshot = { status, error };
    this.listeners.forEach((l) => l());
  }

  /** Загружает Python заранее (открыли редактор), чтобы первый запуск не ждал. */
  warmUp(): Promise<void> {
    if (this.ready) return this.ready;
    if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') {
      this.set('failed', 'Браузер не поддерживает WebAssembly — запуск кода недоступен');
      return Promise.reject(new RunnerUnavailableError(this.snapshot.error!));
    }
    this.set('loading');
    const ready = new Promise<void>((resolve, reject) => {
      let worker: Worker;
      try {
        worker = this.factory();
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      this.worker = worker;
      const timer = setTimeout(() => reject(new Error('Python не загрузился за минуту: проверьте соединение')), LOAD_TIMEOUT_MS);
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.type === 'ready') {
          clearTimeout(timer);
          resolve();
        } else if (msg.type === 'fatal') {
          clearTimeout(timer);
          reject(new Error(msg.error));
          this.crash(msg.error);
        } else {
          this.onRunMessage(msg);
        }
      };
      worker.onerror = (event) => {
        event.preventDefault?.();
        clearTimeout(timer);
        const error = event.message || 'Python остановился с ошибкой';
        reject(new Error(error));
        this.crash(error);
      };
      worker.postMessage({ type: 'init', indexURL: indexURL() } satisfies WorkerRequest);
    });
    this.ready = ready.then(
      () => this.set('ready'),
      (err: Error) => {
        this.kill();
        this.set('failed', `Не удалось загрузить Python: ${err.message}`);
        throw new RunnerUnavailableError(this.snapshot.error!);
      },
    );
    return this.ready;
  }

  /** Прогоняет код на примерах или на всех тестах. onProgress — после каждого теста. */
  async run(task: PracticeTask, code: string, kind: RunKind, onProgress?: (outcome: RunOutcome) => void): Promise<RunOutcome> {
    if (this.active) throw new Error('Предыдущий запуск ещё идёт');
    await this.warmUp();
    const cases = casesFor(task, kind);
    const id = ++this.seq;
    return new Promise<RunOutcome>((finish) => {
      this.active = { id, kind, order: cases.map((c) => c.index), results: new Map(), finish, onProgress };
      this.set('running');
      this.arm();
      this.worker!.postMessage({
        type: 'run',
        indexURL: indexURL(),
        id,
        code,
        entry: task.entry,
        compare: task.compare,
        cases: cases.map(({ index, args, expected }) => ({ index, args, expected })),
      } satisfies WorkerRequest);
    });
  }

  /** «Стоп»: останавливает Python; пройденные тесты остаются в результате. */
  stop() {
    if (!this.active) return;
    this.abort('skipped', true);
  }

  private outcome(run: ActiveRun, stopped = false): RunOutcome {
    const results = run.order.map((index) => run.results.get(index)).filter((r): r is CaseResult => Boolean(r));
    return {
      kind: run.kind,
      results,
      ...(run.loadError !== undefined ? { loadError: run.loadError } : {}),
      ...(run.stdout ? { stdout: run.stdout } : {}),
      ...(stopped ? { stopped } : {}),
      passed: results.filter((r) => r.status === 'pass').length,
      total: run.order.length,
    };
  }

  private onRunMessage(msg: WorkerResponse) {
    const run = this.active;
    if (!run || !('id' in msg) || msg.id !== run.id) return;
    this.arm();
    if (msg.type === 'loaded') {
      run.stdout = msg.stdout;
      if (!msg.ok) run.loadError = msg.error ?? 'Код не выполнился';
    } else if (msg.type === 'case') {
      const r = msg.result;
      run.results.set(msg.index, {
        index: msg.index,
        status: r.ok ? 'pass' : r.error ? 'error' : 'fail',
        got: r.got,
        error: r.error,
        stdout: r.stdout,
        ms: r.ms,
      });
      run.onProgress?.(this.outcome(run));
    } else if (msg.type === 'done') {
      this.complete(this.outcome(run));
    }
  }

  private complete(outcome: RunOutcome) {
    const run = this.active;
    this.disarm();
    this.active = null;
    if (this.snapshot.status === 'running') this.set('ready');
    run?.finish(outcome);
  }

  /** Тайм-аут или «Стоп»: текущий тест получает статус, остальные пропущены, Python перезапустится. */
  private abort(current: 'timeout' | 'skipped', stopped: boolean) {
    const run = this.active!;
    const pending = run.order.filter((index) => !run.results.has(index));
    if (run.loadError === undefined && run.stdout === undefined && current === 'timeout') {
      run.loadError = `Код выполняется дольше ${CASE_TIMEOUT_MS / 1000} с ещё до тестов: нет ли бесконечного цикла на верхнем уровне?`;
    } else {
      pending.forEach((index, i) => run.results.set(index, { index, status: i === 0 ? current : 'skipped' }));
    }
    const outcome = this.outcome(run, stopped);
    this.kill();
    this.set('idle');
    this.complete(outcome);
  }

  private crash(error: string) {
    if (this.active) {
      this.active.loadError ??= `Python остановился с ошибкой: ${error}`;
      const outcome = this.outcome(this.active);
      this.kill();
      this.set('idle');
      this.complete(outcome);
    }
  }

  private arm() {
    this.disarm();
    this.watchdog = setTimeout(() => this.abort('timeout', false), CASE_TIMEOUT_MS);
  }

  private disarm() {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = null;
  }

  private kill() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
  }
}

let shared: PythonRunner | null = null;

/** Один раннер на вкладку: Python грузится один раз для всех задач. */
export const getRunner = () => (shared ??= new PythonRunner());
