import type { ContentBlock, PracticeCase, PracticeCompare, SqlCell, SqlPracticeCase, SqlPracticeCompare } from '../../types';
import type { SqlTable } from './sqlHarness';

/** Задача с запуском кода на Python: функция entry на тестах. */
export interface PythonTask {
  lang?: 'python';
  entry: string;
  starter: string;
  compare: PracticeCompare;
  cases: PracticeCase[];
}

/** SQL-задача: запрос к таблицам schema, результат сверяется со строками тестов. */
export interface SqlTask {
  lang: 'sql';
  schema: string;
  columns: string[];
  starter: string;
  compare: SqlPracticeCompare;
  cases: SqlPracticeCase[];
}

/** Задача с запуском кода из блока practice условия. */
export type PracticeTask = PythonTask | SqlTask;
export type PracticeLang = 'python' | 'sql';

export const taskLang = (task: PracticeTask): PracticeLang => task.lang ?? 'python';

/** SQL: что вернуть и важен ли порядок строк — одной строкой под заголовком. */
export const sqlContract = (task: SqlTask) =>
  `Колонки результата: ${task.columns.join(', ')} · ${task.compare === 'ordered' ? 'порядок строк важен' : 'порядок строк не важен'}`;

/** Значение ячейки как в psql: NULL отдельно, true/false — t/f, как их печатает PostgreSQL. */
export const sqlCellText = (value: SqlCell | undefined): string => {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'boolean') return value ? 't' : 'f';
  return String(value);
};

export const findPracticeTask = (blocks: ContentBlock[] | undefined): PracticeTask | null => {
  const data = blocks?.find((b) => b.type === 'practice')?.data;
  if (!data?.starter || !Array.isArray(data.cases) || data.cases.length === 0) return null;
  if (data.lang === 'sql') {
    if (!data.schema_sql || !Array.isArray(data.columns) || data.columns.length === 0) return null;
    return {
      lang: 'sql',
      schema: data.schema_sql,
      columns: data.columns,
      starter: data.starter,
      compare: data.compare === 'ordered' ? 'ordered' : 'unordered',
      cases: data.cases as SqlPracticeCase[],
    };
  }
  if (!data.entry) return null;
  return { lang: 'python', entry: data.entry, starter: data.starter, compare: (data.compare as PracticeCompare | undefined) ?? 'exact', cases: data.cases as PracticeCase[] };
};

export type CaseStatus = 'pass' | 'fail' | 'error' | 'timeout' | 'skipped';

export interface CaseResult {
  /** Номер теста в task.cases. */
  index: number;
  status: CaseStatus;
  got?: string | null;
  error?: string | null;
  stdout?: string;
  ms?: number;
  /** SQL: результат запроса, данные теста и номера несовпавших строк. */
  table?: SqlTable | null;
  input?: SqlTable[];
  note?: string;
  missing?: number[];
  extra?: number[];
}

/** examples — только примеры («Запустить»), all — все тесты («Проверить» / «Сдать»). */
export type RunKind = 'examples' | 'all';

export interface RunOutcome {
  kind: RunKind;
  results: CaseResult[];
  /** Код не выполнился целиком (синтаксис, исключение на верхнем уровне, нет функции). */
  loadError?: string;
  /** Вывод print на верхнем уровне решения. */
  stdout?: string;
  /** Прогон остановлен кнопкой «Стоп». */
  stopped?: boolean;
  passed: number;
  total: number;
}

export function casesFor(task: SqlTask, kind: RunKind): (SqlPracticeCase & { index: number })[];
export function casesFor(task: PythonTask, kind: RunKind): (PracticeCase & { index: number })[];
export function casesFor(task: PracticeTask, kind: RunKind): { index: number; example?: boolean }[];
export function casesFor(task: PracticeTask, kind: RunKind) {
  return (task.cases as { example?: boolean }[]).map((c, index) => ({ ...c, index })).filter((c) => kind === 'all' || c.example);
}

/** Балл за тесты 0..10: доля пройденных. */
export const testsScore = (passed: number, total: number) => (total > 0 ? Math.round((10 * passed) / total) : 0);

/** Значение в записи Python json.dumps: «[1, 2]», «{"a": 1}», True/False/None — как в Python. */
export const pyValue = (value: unknown): string => {
  if (value === null || value === undefined) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (Array.isArray(value)) return `[${value.map(pyValue).join(', ')}]`;
  if (typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>).map(([k, v]) => `${JSON.stringify(k)}: ${pyValue(v)}`).join(', ')}}`;
  }
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
};

/** Результат из харнесса приходит JSON-строкой: показываем его тоже по-питоновски. */
export const pyFromJson = (text: string | null | undefined): string => {
  if (text === null || text === undefined) return 'None';
  try {
    return pyValue(JSON.parse(text));
  } catch {
    return text;
  }
};

/** Вызов теста: two_sum([2, 7], 9). */
export const callText = (entry: string, args: unknown[]) => `${entry}(${args.map(pyValue).join(', ')})`;

const storageKey = (slug: string) => `practice:v1:${slug}`;

/** Код решения на странице вопроса переживает перезагрузку; хранилище может быть недоступно. */
export const loadCode = (slug: string): string | null => {
  try {
    return window.localStorage.getItem(storageKey(slug));
  } catch {
    return null;
  }
};

export const saveCode = (slug: string, code: string | null) => {
  try {
    if (code === null) window.localStorage.removeItem(storageKey(slug));
    else window.localStorage.setItem(storageKey(slug), code);
  } catch {
    /* приватный режим или переполнение: код живёт только в памяти */
  }
};

/** Код в ИИ-проверку: столько символов хватает на решение задачи собеседования. */
const CODE_CONTEXT_MAX = 2500;

/** Код кандидата и результат тестов — контекст для ИИ, который оценивает объяснение. */
export const codeReviewContext = (code: string | undefined, outcome: RunOutcome | undefined, lang: PracticeLang = 'python') => {
  const trimmed = (code ?? '').trim();
  if (!trimmed) return undefined;
  const tests = outcome
    ? outcome.loadError
      ? 'код не выполнился'
      : `пройдено ${outcome.passed} из ${outcome.total}`
    : 'код ещё не сдан';
  const cut = lang === 'sql' ? '-- …код обрезан' : '# …код обрезан';
  const body = trimmed.length > CODE_CONTEXT_MAX ? `${trimmed.slice(0, CODE_CONTEXT_MAX)}\n${cut}` : trimmed;
  return `${lang === 'sql' ? 'Запрос' : 'Код'} кандидата (тесты: ${tests}):\n\`\`\`${lang}\n${body}\n\`\`\``;
};
