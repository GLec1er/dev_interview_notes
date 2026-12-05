/**
 * Python в Web Worker: Pyodide грузится один раз, решение и тесты выполняет харнесс
 * (тот же файл, что проверяет тесты в CI). Зависший код главный поток останавливает
 * через worker.terminate(), поэтому здесь тайм-аутов нет.
 */
import { loadPyodide, type PyodideInterface } from 'pyodide';
import harness from './harness.py?raw';
import type { PythonRequest, WorkerResponse } from './protocol';

// Типы WebWorker конфликтуют с DOM в одном tsconfig: описываем только то, что используем
const ctx = self as unknown as {
  postMessage: (msg: WorkerResponse) => void;
  onmessage: ((event: MessageEvent<PythonRequest>) => void) | null;
};

let python: Promise<PyodideInterface> | null = null;

const boot = (indexURL: string) => {
  python ??= loadPyodide({ indexURL, stdout: () => {}, stderr: () => {}, stdin: () => null }).then((py) => {
    py.runPython(harness);
    return py;
  });
  return python;
};

const post = (msg: WorkerResponse) => ctx.postMessage(msg);

ctx.onmessage = async (event: MessageEvent<PythonRequest>) => {
  const msg = event.data;
  let py: PyodideInterface;
  try {
    py = await boot(msg.indexURL);
  } catch (err) {
    python = null;
    post({ type: 'fatal', error: err instanceof Error ? err.message : String(err) });
    return;
  }
  if (msg.type === 'init') {
    post({ type: 'ready' });
    return;
  }
  const load = JSON.parse(py.globals.get('load_solution')(msg.code, msg.entry) as string);
  post({ type: 'loaded', id: msg.id, ok: load.ok, error: load.error, stdout: load.stdout });
  if (load.ok) {
    const runCase = py.globals.get('run_case');
    for (const c of msg.cases) {
      const result = JSON.parse(runCase(JSON.stringify(c.args), JSON.stringify(c.expected), msg.compare) as string);
      post({ type: 'case', id: msg.id, index: c.index, result });
    }
    runCase.destroy?.();
  }
  post({ type: 'done', id: msg.id });
};
