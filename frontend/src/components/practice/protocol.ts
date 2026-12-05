import type { PracticeCompare, SqlCell, SqlPracticeCompare } from '../../types';
import type { SqlTable } from './sqlHarness';

/** Сообщения между страницей и Web Worker с Python. */
export type PythonRequest =
  | { type: 'init'; indexURL: string }
  | {
      type: 'run';
      indexURL: string;
      id: number;
      code: string;
      entry: string;
      compare: PracticeCompare;
      cases: { index: number; args: unknown[]; expected: unknown }[];
    };

/** Сообщения между страницей и Web Worker с PostgreSQL (PGlite). */
export type SqlRequest =
  | { type: 'init' }
  | {
      type: 'run';
      id: number;
      code: string;
      schema: string;
      compare: SqlPracticeCompare;
      width: number;
      cases: { index: number; setup?: string; expected: SqlCell[][] }[];
    }
  /** Данные теста без запуска кода: таблицы примера до первого «Запустить». */
  | { type: 'preview'; id: number; schema: string; setup?: string };

export type WorkerRequest = PythonRequest | SqlRequest;

export interface HarnessResult {
  ok: boolean;
  got: string | null;
  error: string | null;
  stdout: string;
  ms: number;
  /** Ошибка не зависит от теста (синтаксис SQL): показываем её как «код не выполнился». */
  fatal?: boolean;
  table?: SqlTable | null;
  input?: SqlTable[];
  note?: string;
  missing?: number[];
  extra?: number[];
}

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'fatal'; error: string }
  | { type: 'loaded'; id: number; ok: boolean; error: string | null; stdout: string }
  | { type: 'case'; id: number; index: number; result: HarnessResult }
  | { type: 'done'; id: number }
  | { type: 'preview'; id: number; tables: SqlTable[]; error: string | null };
