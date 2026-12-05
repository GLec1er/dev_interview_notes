/**
 * Поля главы, которые читает интерфейс (движок их не трогает). Главы пока JS без типов (`chapters/chN.ts`
 * с `@ts-nocheck`), поэтому здесь описано то, на что опирается UI; лишние поля главы допустимы.
 */
import type { Analysis, Derived, Lab, BlockDef } from '../types';

export type StepKind = 'req' | 'est' | 'api' | 'map' | 'sum';
export interface LabStep {
  id: string;
  title: string;
  sub?: string;
  kind: StepKind;
  stage?: string;
  tag?: string;
  guide?: string;
}

/** [id NFR, сила 1 «влияет» | 2 «определяет», почему]. */
export type Shape = [string, 1 | 2, string];
export interface ReqItem {
  text: string;
  in: boolean;
  why: string;
  to?: string;
  nfr?: string;
  shapes?: Shape[];
}
export interface ReqGroup {
  kind?: 'fr' | 'nfr' | string;
  title: string;
  q?: string;
  desc?: string;
  items: ReqItem[];
}
export interface Nfr {
  id: string;
  name: string;
  en: string;
  what: string;
  metric: string;
  drives: string;
  here: string;
  key?: boolean;
}
export interface Requirements {
  intro: string;
  conclusion: string;
  groups: ReqGroup[];
  nfr?: Nfr[];
  start?: {
    title: string;
    text: string;
    chain: { t: string; d: string }[];
    skipTitle?: string;
    skip: { t: string; d: string }[];
    revisit: string;
  };
  future?: { fr: string; breaks: string[]; now: string; why: string; fix: string }[];
}

export interface EstInput {
  id: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
}
export interface EstRow {
  short: string;
  label: string;
  uses: string[];
  from: number[];
  formula?: string;
  v: number;
  peak?: boolean;
  flows?: string[];
  to: string;
  why: string;
  calc: (d: Derived, est: Record<string, number>, fmt: (n: number) => string) => string;
}
export interface Estimate {
  intro: string;
  scnNote?: string;
  inputs: EstInput[];
  rows: (d: Derived) => EstRow[];
  conclusion: (d: Derived) => string;
}
export interface ScenarioParam {
  id: string;
  label: string;
  unit: string;
  stops: number[];
  value: number;
  hint: string;
}

export interface Endpoint {
  id: string;
  method: string;
  path: string;
  title: string;
  who: string;
  about: string;
  flow?: string;
  key?: boolean;
  extra?: string;
  example?: string;
  headers?: string[];
  /** [имя, где, тип, обязательный, описание] */
  params?: [string, string, string, boolean, string][];
  body?: unknown;
  /** [имя, тип, обязательный, зачем] */
  bodyFields?: [string, string, boolean, string][];
  ok: { status: string; headers?: string[]; body: unknown };
  fields?: [string, string][];
  /** [HTTP, code, когда] */
  errors: [number, string, string][];
  sql?: string;
  writes: string[];
  reads: string[];
}
export interface ApiColumn {
  n: string;
  t: string;
  k?: string;
  c?: string;
  d: string;
  ref?: { t: string; c: string; soft?: boolean };
}
export interface ApiTable {
  name: string;
  db: string;
  rows?: string;
  why: string;
  cols: ApiColumn[];
  extra?: string[];
}
export interface Api {
  intro: string;
  conventions: { k: string; v: string }[];
  journeyTitle?: string;
  journey: { ep?: string; text: string }[];
  endpoints: Endpoint[];
  dbs: { id: string; name: string; owner: string }[];
  tables: ApiTable[];
  more?: {
    intro: string;
    tables: { name: string; when: string; cols: string }[];
    endpoints: { ep: string; when: string }[];
  };
  quiz: { q: string; a: string }[];
}

export interface ProblemOption {
  v: string;
  label: string;
  note: string;
  ext?: boolean;
}
export interface Problem {
  id: string;
  icon: string;
  title: string;
  key?: string;
  problem: string;
  params?: EstInput[];
  hint?: string;
  options?: ProblemOption[];
  best?: string[];
  say: string;
  /** Тип блока, чьи настройки решают проблему (вместо вариантов). */
  settings?: string;
}
export interface MetricDef {
  id: string;
  label: string;
  bad?: boolean;
  sub?: string;
}
export interface Goal {
  text: string;
  check: (r: Analysis) => unknown;
}

export interface SummaryX {
  d: Derived;
  r: Analysis;
  choice: (key: string) => { p: Problem; o: ProblemOption; ok: boolean; say: string };
  has: (t: string) => boolean;
  fmt: (n: number) => string;
  cfgOf: (t: string) => Record<string, string | number> | undefined;
  lb: string;
  shards: number;
  rc: Record<string, string | number> | undefined;
  bookLat: number;
  extras: string[];
}
export interface Summary {
  db: string;
  core: string[];
  script: (x: SummaryX) => { step: string; min: number; text: string }[];
  estCard: (d: Derived, fmt: (n: number) => string) => string;
  badRow: { label: string; ids: string[] };
  says: Record<string, Record<string, string>>;
  tradeoffs: { pick: string; alt: string; why: string }[];
  pitfalls: string[];
  questions: { q: string; a: string }[];
}

export interface Fit {
  use: string;
  avoid: string;
  limits: string;
}
/** Блок с полями интерфейса: иконка, логотип, группа палитры, «эксперимент». */
export interface UiBlock extends BlockDef {
  icon?: string;
  logo?: string;
  brand?: string;
  group?: string;
  tag?: string;
  extra?: boolean;
  alsoExp?: boolean;
  multi?: boolean;
  repLabel?: string;
  fit?: Fit;
  hints?: Record<string, string>;
  notes?: Record<string, Record<string, string>>;
  learn: BlockDef['learn'] & {
    plus?: string[];
    more?: { title: string; items: [string, string][] }[];
  };
}

export interface UiLab extends Lab {
  subtitle?: string;
  intro: string;
  steps: LabStep[];
  requirements: Requirements;
  estimate: Estimate;
  api: Api;
  board: { w: number; h: number };
  scenario: ScenarioParam[];
  groups?: string[];
  expGroups?: string[];
  blocks: Record<string, UiBlock>;
  problems: Problem[];
  metrics: MetricDef[];
  goals: Record<string, Goal[]>;
  summary: Summary;
  kpiFlows: { id: string; label: string }[];
  mainFlow: string;
  cx?: [number, number];
  linkWhy?: (a: string, b: string) => string | undefined;
}
