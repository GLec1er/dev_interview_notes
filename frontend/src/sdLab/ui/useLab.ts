/** Контекст главы: `useLab()` и типы его API. Провайдер — в LabContext.tsx. */
import { createContext, useContext } from 'react';
import type * as E from '../engine';
import type { Analysis, Deep } from '../types';
import type { LabStep, UiLab } from './labTypes';
import type { LabState } from './state';

export type Adapted = ReturnType<typeof E.adapt>;
export interface AskOptions {
  title: string;
  text?: string;
  ok?: string;
  danger?: boolean;
}

export interface LabApi {
  L: UiLab;
  st: LabState;
  /** Меняет состояние и сохраняет его (localStorage и аккаунт). */
  setSt: (fn: (s: LabState) => LabState) => void;
  step: LabStep;
  go: (i: number) => void;
  stepDone: (s: LabStep) => boolean;
  /** Схема ученика (или переданный граф) под сценарием шага. */
  analyze: (stage: string, graph?: LabState['graph']) => Analysis;
  /** Эталон под текущий сценарий и решения из книги. */
  refFor: (stage: string) => Adapted;
  deepFor: (stage: string) => Deep;
  scn: () => Record<string, number>;
  scnText: () => string;
  scnVal: (x: UiLab['scenario'][number], v: number) => string;
  reqScore: () => { ok: number; total: number };
  /** Формулировка для глав по книге и для собственных разборов (там нет «как в книге»). */
  bk: (book: string, own: string) => string;
  bookTitle: string;
  toast: (text: string) => void;
  ask: (o: AskOptions) => Promise<boolean>;
  /** Сбросить главу (итог, начало пробного интервью). */
  reset: (patch?: Partial<LabState>) => void;
}

export const Ctx = createContext<LabApi | null>(null);

export const useLab = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLab: нет LabProvider');
  return v;
};
