/// <reference types="node" />
/** Общее для проверок симулятора: умолчания оценки и сценария главы, старый JS-движок в отдельном контексте. */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import type { Analysis, Inputs, Lab } from '../types';
import type * as Engine from '../engine';

/** Поля главы, которые читают проверки (полные типы интерфейса — в ui/labTypes.ts). */
export type TestLab = Lab & {
  steps: { kind: string; stage?: string }[];
  estimate: { inputs: { id: string; value: number }[] };
  problems: { key?: string; params?: { id: string; value: number }[]; options?: { v: string; label: string; note: string }[]; best?: string[] }[];
  scenario: { id: string; value: number; stops: number[] }[];
  goals: Record<string, { text: string; check: (r: Analysis) => unknown }[]>;
};

export const PUBLIC_SD_LAB = fileURLToPath(new URL('../../../public/sd-lab/', import.meta.url));

/** Номера глав iframe-версии (папки public/sd-lab/chN). */
export const publicChapters = () =>
  readdirSync(PUBLIC_SD_LAB)
    .filter((d) => /^ch\d+$/.test(d))
    .map((d) => Number(d.slice(2)))
    .sort((a, b) => a - b);

/** Умолчания, как в sd-lab-tests/test-contract.js: значения оценки и ползунков, лучший вариант каждого решения. */
export function defaults(L: TestLab): { est: Inputs; params: Record<string, number>; choices: Record<string, string> } {
  const est: Inputs = {},
    params: Record<string, number> = {};
  L.estimate.inputs.forEach((i) => (est[i.id] = i.value));
  L.problems.forEach((p) => (p.params || []).forEach((x) => (params[x.id] = x.value)));
  L.scenario.forEach((x) => (params[x.id] = x.value));
  const choices = Object.fromEntries(L.problems.filter((p) => p.options).map((p) => [p.key as string, (p.best || [(p.options as { v: string }[])[0].v])[0]]));
  return { est, params, choices };
}

/** Ключи этапов карты (шаги kind: 'map'). */
export const mapStages = (L: TestLab) => L.steps.filter((s) => s.kind === 'map').map((s) => s.stage as string);


type OldEngine = Pick<typeof Engine, 'analyze' | 'adapt' | 'addBlock' | 'refGraph' | 'canLink' | 'linkTargets' | 'contract' | 'tuneOf' | 'optsOf' | 'TUNE' | 'sizable' | 'TARGET'>;

/** Выполняет файлы iframe-версии (пути от public/sd-lab) в новом vm-контексте, где window — сам контекст, как в браузере. */
export function runOld(files: string[]): Record<string, unknown> {
  const ctx = vm.createContext({});
  vm.runInContext('window = globalThis', ctx);
  for (const file of files) {
    const path = join(PUBLIC_SD_LAB, file);
    vm.runInContext(readFileSync(path, 'utf8'), ctx, { filename: path });
  }
  return ctx;
}

/** Старый движок и глава из public/sd-lab в своём контексте: через глобальные LabKit, LabEngine, LAB. */
export function loadOld(n: number): { E: OldEngine; L: TestLab } {
  const ctx = runOld(['lab/kit.js', 'lab/engine.js', `ch${n}/ch${n}.js`]);
  return { E: ctx.LabEngine as OldEngine, L: ctx.LAB as TestLab };
}
