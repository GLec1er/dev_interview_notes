/**
 * Состояние главы. Формат совместим с прежней iframe-версией (`public/sd-lab/lab/lab.js`): тот же ключ
 * `sd-lab-chN` в localStorage и та же схема `{ v: 1, … }`, поэтому прогресс переезжает без миграции,
 * а `useSdProgress` синхронизирует его с аккаунтом как раньше.
 */
import type { Deep, Graph, Inputs } from '../types';
import type { UiLab } from './labTypes';

export interface IvResult {
  ms: number;
  limit: number;
  req: { ok: number; total: number };
  goals: { title: string; list: { text: string; ok: boolean }[] }[];
  probs: { title: string; ok: boolean }[];
}

export interface LabState {
  step: number;
  visited: Record<string, boolean>;
  req: Record<string, boolean>;
  reqChecked: boolean;
  est: Inputs;
  graph: Graph;
  deep: Deep;
  /** Поток, оставленный на карте один (клик по легенде). */
  show: string | null;
  palClosed: Record<string, boolean>;
  interview: { start: number; until: number } | null;
  ivResult: IvResult | null;
  /**
   * Сколько шагов пройдено (как «Пройдено N из M» в шапке). Пишется при каждом сохранении и не читается обратно:
   * его берут каталог глав (гость — из localStorage) и сервер для GET /me/sd-progress (ждёт целое ≥ 0).
   */
  done?: number;
}

export const fresh = (L: UiLab): LabState => {
  const est: Inputs = {},
    params: Record<string, number> = {},
    choices: Record<string, string> = {};
  L.estimate.inputs.forEach((i) => (est[i.id] = i.value));
  L.problems.forEach((p) => {
    (p.params || []).forEach((x) => (params[x.id] = x.value));
    if (p.options && p.key) choices[p.key] = p.options[0].v;
  });
  L.scenario.forEach((x) => (params[x.id] = x.value));
  return {
    step: 0,
    visited: {},
    req: {},
    reqChecked: false,
    est,
    graph: { nodes: [], edges: [] },
    deep: { params, choices },
    show: null,
    palClosed: {},
    interview: null,
    ivResult: null,
  };
};

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Obj) : {};
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Сохранение могло остаться от старой версии главы: блок переименовали, шаг убрали, решение удалили.
 * Берём из него только то, что глава знает сейчас; остальное заменяем значениями по умолчанию.
 */
export const clean = (L: UiLab, raw: unknown): LabState => {
  const s = obj(raw),
    f = fresh(L);
  const pick = <T>(into: Record<string, T>, from: Obj, ok: (k: string, v: unknown) => boolean) => {
    Object.keys(into).forEach((k) => {
      if (from[k] !== undefined && ok(k, from[k])) into[k] = from[k] as T;
    });
    return into;
  };
  const g = obj(s.graph);
  const nodes = (Array.isArray(g.nodes) ? g.nodes : [])
    .map(obj)
    .filter((n) => typeof n.id === 'string' && typeof n.type === 'string' && L.blocks[n.type])
    .map((n) => ({
      ...n,
      id: n.id as string,
      type: n.type as string,
      x: Number(n.x) || 0,
      y: Number(n.y) || 0,
    }));
  const ids = new Set(nodes.map((n) => n.id));
  const edges = (Array.isArray(g.edges) ? g.edges : [])
    .map(obj)
    .filter((e) => ids.has(e.from as string) && ids.has(e.to as string) && e.from !== e.to)
    .map((e) => ({ from: e.from as string, to: e.to as string }));
  const opts = Object.fromEntries(
    L.problems
      .filter((p) => p.options && p.key)
      .map((p) => [p.key as string, p.options!.map((o) => o.v)]),
  );
  const deep = obj(s.deep),
    iv = obj(s.interview),
    ivr = obj(s.ivResult);
  const st: LabState = {
    ...f,
    step: Math.max(0, Math.min(L.steps.length - 1, Number(s.step) | 0)),
    visited: obj(s.visited) as Record<string, boolean>,
    req: obj(s.req) as Record<string, boolean>,
    reqChecked: !!s.reqChecked,
    palClosed: obj(s.palClosed) as Record<string, boolean>,
    est: pick(f.est, obj(s.est), (_k, v) => isNum(v)),
    graph: { nodes, edges },
    deep: {
      params: pick(f.deep.params, obj(deep.params), (_k, v) => isNum(v)),
      choices: pick(f.deep.choices, obj(deep.choices), (k, v) =>
        (opts[k] || []).includes(v as string),
      ),
    },
    show: L.flows.some((x) => x.id === s.show) ? (s.show as string) : null,
    interview: isNum(iv.start) && isNum(iv.until) ? { start: iv.start, until: iv.until } : null,
    ivResult:
      isNum(ivr.ms) && Array.isArray(ivr.goals) && Array.isArray(ivr.probs)
        ? (ivr as unknown as IvResult)
        : null,
  };
  // Сценарий ходит по stops: старое значение вне шкалы притягиваем к ближайшему.
  L.scenario.forEach((x) => {
    const v = st.deep.params[x.id];
    if (!x.stops.includes(v))
      st.deep.params[x.id] = x.stops.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  });
  return st;
};

export const storageKey = (L: UiLab) => 'sd-lab-' + L.id;

export const loadState = (L: UiLab): LabState => {
  try {
    const raw = localStorage.getItem(storageKey(L));
    const s: unknown = raw ? JSON.parse(raw) : null;
    if (s && obj(s).v === 1) return clean(L, s);
  } catch {
    /* повреждённое сохранение или приватный режим: начинаем с чистого листа */
  }
  return fresh(L);
};

/** Пишет в localStorage и возвращает то, что ушло (для синхронизации с аккаунтом). */
export const saveState = (L: UiLab, st: LabState): Record<string, unknown> => {
  const s = { v: 1, ...st };
  try {
    localStorage.setItem(storageKey(L), JSON.stringify(s));
  } catch {
    /* приватный режим: прогресс останется в памяти и, у вошедшего, на сервере */
  }
  return s;
};
