import type { PracticeCompare } from '../../types';

/** Сообщения между страницей и Web Worker с Python. */
export type WorkerRequest =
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

export interface HarnessResult {
  ok: boolean;
  got: string | null;
  error: string | null;
  stdout: string;
  ms: number;
}

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'fatal'; error: string }
  | { type: 'loaded'; id: number; ok: boolean; error: string | null; stdout: string }
  | { type: 'case'; id: number; index: number; result: HarnessResult }
  | { type: 'done'; id: number };
