/**
 * Типы System Design симулятора: глава (`window.LAB` в public/sd-lab/chN/chN.js), граф на карте и результат движка.
 *
 * Главы — данные с функциями (derive, model, rules, check); src/sdLab/chapters/chN.ts пока без проверки типов,
 * поэтому типы описывают то, на что опираются движок и интерфейс; у главы и у блоков бывают и свои поля —
 * для них оставлены индексные сигнатуры.
 */
import type { LabKit } from './kit';

/** Тип блока (ключ в `lab.blocks`). Шаг цепочки потока может принимать любой из нескольких типов. */
export type BlockType = string;
export type ChainStep = BlockType | BlockType[];

export type CfgValue = string | number;
/** Настройки «тяжёлого» блока (см. TUNE): шарды, реплики, партиции… Набор полей зависит от `def.tune`. */
export type Cfg = Record<string, CfgValue>;

export interface GraphNode {
  id: string;
  type: BlockType;
  x: number;
  y: number;
  cfg?: Cfg;
}
export interface Edge {
  from: string;
  to: string;
}
export interface Graph {
  nodes: GraphNode[];
  edges: Edge[];
}

/** Ответы ученика на шаге оценки: id поля → число. */
export type Inputs = Record<string, number>;
/** Сценарий и решения углубления: ползунки (params) и выбранные варианты (choices). */
export interface Deep {
  params: Record<string, number>;
  choices: Record<string, string>;
}
/** Что глава вывела из оценки (`lab.derive`): потоки, объёмы, доли. Формат свой у каждой главы. */
export type Derived = Record<string, number>;

export type TuneKind = 'sql' | 'kafka' | 'rabbit' | 'kv' | 'cell' | 'admit' | 'gw' | 'lb';
export type TuneOpt = number | { v: CfgValue; label: string; note?: string };

export interface TuneField {
  id: string;
  label: string;
  /** Так делают в книге (остальное — эксперименты). */
  book?: boolean;
  hint?: string;
  when?: (cfg: Cfg, def: BlockDef) => unknown;
  opts: TuneOpt[] | ((def: BlockDef) => TuneOpt[] | undefined);
  value: CfgValue | ((def: BlockDef) => CfgValue | undefined);
}

export interface BlockDef {
  name: string;
  /** Группа в палитре: svc, db, cache, edge… */
  cat: string;
  learn: { what: string; minus: string[]; [key: string]: unknown };
  /** Мощность одной копии в единицах потока главы. */
  cap?: number;
  /** Задержка, мс. */
  lat?: number;
  /** Цена копии, $/мес. */
  cost?: number;
  /** Условная сложность. */
  cx?: number;
  maxRep?: number;
  tune?: TuneKind;
  db?: boolean;
  cache?: boolean;
  /** Прозрачный блок между шагами цепочки (балансировщик, роутер ячеек). */
  via?: boolean;
  /** Шлюз (rate limiter, виртуальная очередь): не отвечает сам, а задерживает или отказывает. */
  gate?: boolean;
  /** Кэш висит только перед походом в БД. */
  at?: 'db';
  /** Какую долю каких потоков забирает блок сбоку (кэш, CDN, rate limiter). */
  absorb?: Record<string, number> | ((d: Derived, cfg: Cfg) => Record<string, number> | undefined);
  /** Типовые стрелки: [откуда, куда], 'self' — сам блок. */
  links?: [ChainStep | 'self', ChainStep | 'self'][];
  /** Без каких блоков этот бесполезен: их добавляем следом. */
  bring?: BlockType[];
  /** Какие стрелки он заменяет. */
  drop?: [BlockType, BlockType][];
  pos?: [number, number];
  opts?: Partial<Record<'shards' | 'brokers' | 'partitions', number[]>>;
  shardKeys?: { v: string; label: string; skew?: number }[];
  noRepl?: boolean;
  hotKey?: number;
  hotFix?: string;
  brokerCap?: number;
  overload?: string;
  adaptWhy?: string;
  [key: string]: unknown;
}

export interface FlowDef {
  id: string;
  label: string;
  color: string;
  chain: ChainStep[];
  rate: (d: Derived) => number;
  write?: boolean;
  optional?: boolean;
  /** Поток идёт от первого блока, но не нагружает его (агент логов рядом с Gateway). */
  side?: boolean;
  [key: string]: unknown;
}

export interface ReferenceStage {
  /** Узел: тип или [тип, id, [x, y]]. */
  nodes: (BlockType | [BlockType, string?, [number, number]?])[];
  edges: [string, string][];
  cfg?: Record<string, Cfg>;
  adapt?: ({ add: BlockType; from: BlockType; id?: string; pos?: [number, number]; why: string } | { replace: BlockType; with: BlockType; why: string })[];
  /** Тип роутера ячеек: последний шаг подгонки эталона. */
  cells?: BlockType;
}

export interface Warning {
  lvl: 'bad' | 'warn' | 'info';
  text: string;
}

export interface Badge {
  icon: string;
  title: string;
}

export interface ClusterPart {
  share: number;
  pU: number;
  rU: number;
}

/** Блок на карте во время расчёта. model(ctx) главы может менять и добавлять поля. */
export interface NodeState {
  id: string;
  type: BlockType;
  def: BlockDef;
  cfg: Cfg;
  /** Поток через блок, в единицах главы; wload — его запись. */
  load: number;
  wload: number;
  flows: Record<string, number>;
  capMult: number;
  maxRep: number;
  badges: Badge[];
  rep: number;
  util: number;
  /** Множитель задержки от очереди. */
  q: number;
  want?: number;
  capTotal?: number;
  cluster?: Record<string, unknown> & { shards?: ClusterPart[] };
  explain?: string[];
  limit?: string;
  need?: string;
  latAdd?: number;
  consumerOf?: NodeState;
  lbBy?: NodeState;
  cells?: number;
  hotKey?: number;
  minRep?: number;
  minRepWhy?: string;
  limitWhy?: string;
  needWhy?: string;
  why?: IdleWhy;
  /** Через блок идут только необязательные (фоновые) потоки. */
  bg?: boolean;
  [key: string]: unknown;
}

export type FlowStep = { id: string } | { k: string; v: number };

export interface FlowResult {
  id: string;
  label: string;
  color: string;
  optional: boolean;
  rate: number;
  ok: boolean;
  /** p — доля потока, дошедшая до узла; lp — вес узла в средней задержке. */
  path: { id: string; p: number; lp: number }[];
  steps: FlowStep[];
  /** [последний достигнутый тип, недостающий шаг]; первый null — нет даже начала потока. */
  missing: [BlockType | null, ChainStep] | null;
  extraLat: number;
  lat: number;
  cached?: boolean;
  /** Какая доля потока проходит сквозь перегруженные блоки. */
  pass?: number;
  [key: string]: unknown;
}

export interface AnalyzeCtx {
  d: Derived;
  deep: Deep;
  stage: string;
  graph: Graph;
  nodes: Record<string, NodeState>;
  flows: FlowResult[];
  out: Record<string, string[]>;
  edgeLoad: Record<string, Record<string, number>>;
  cx: number;
  cost: number;
  metrics: Record<string, unknown>;
  warnings: Warning[];
  warn: (lvl: Warning['lvl'], text: string) => void;
}

export interface Metrics {
  maxU: number;
  bottleneck: NodeState | null;
  bgU: number;
  routed: boolean;
  /** Какая доля запросов обслуживается: 1 — всё, 0 — схема не достроена. */
  served: number;
  cost: number;
  cx: number;
  [key: string]: unknown;
}

export interface Analysis {
  d: Derived;
  graph: Graph;
  nodes: Record<string, NodeState>;
  flows: FlowResult[];
  edgeLoad: Record<string, Record<string, number>>;
  edgePass: Record<string, Record<string, number>>;
  warnings: Warning[];
  m: Metrics;
}

/** Почему через блок не идёт ни один поток: off — не подключён, dup — такой блок уже работает, useless — не участвует в главе. */
export interface IdleWhy {
  kind: 'off' | 'dup' | 'useless';
  text: string;
}

export interface AddBlockResult {
  graph: Graph;
  /** id добавленного блока. */
  id: string;
  /** Типы блоков, которые пришли вместе с ним (def.bring). */
  brought: BlockType[];
  /** Стрелки, которые он заменил (def.drop). */
  dropped: Edge[];
}

export interface SizeResult {
  cfg: Cfg;
  r: Analysis;
  /** Блок и те, кого он кормит, загружены не больше TARGET. */
  ok: boolean;
}

export interface Blocker {
  name: string;
  util: number;
  limit?: string;
  need?: string;
}

export interface AdaptResult {
  graph: Graph;
  r: Analysis;
  /** Расчёт эталона из книги без изменений. */
  before: Analysis;
  changes: string[];
  original: boolean;
  ok: boolean;
  blockers: Blocker[];
}

/** Глава симулятора (`window.LAB`). Поля интерфейса шагов (requirements, estimate, api, summary…) описаны в ui/labTypes.ts. */
export interface Lab {
  id: string;
  n: number;
  title: string;
  /** В чём измеряется поток: rps (по умолчанию), события, строки. */
  unit?: string;
  blocks: Record<BlockType, BlockDef>;
  flows: FlowDef[];
  derive: (inputs: Inputs, deep: Deep) => Derived;
  model?: (ctx: AnalyzeCtx) => void;
  rules?: (ctx: AnalyzeCtx) => void;
  reference: Record<string, ReferenceStage>;
  overload?: string;
  bgNote?: string;
  /** Кэш осмысленных стрелок (linkPairs). */
  _pairs?: Set<string>;
  [key: string]: unknown;
}

/**
 * Аргумент главы (src/sdLab/chapters/chN.ts): то, что в iframe-версии глава брала из `window`.
 * LAB — сама глава: summary.script и estimate ссылаются на неё через `g.LAB`; loadChapter кладёт её сюда после создания.
 */
export interface ChapterScope {
  LabKit: typeof LabKit;
  LAB?: Lab;
}
