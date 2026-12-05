// @vitest-environment node
/// <reference types="node" />
/**
 * Эквивалентность порта: старый JS-движок на JS-главе (public/sd-lab, в своём vm-контексте) и TS-движок на TS-главе
 * считают одинаково. Сравниваются не только m, warnings и util, а весь результат: узлы (нагрузка, реплики, пояснения,
 * причины простоя), потоки, нагрузка и пропуск по стрелкам, подгонка эталона (изменения, blockers).
 * Когда iframe-версию уберут, эта проверка уйдёт вместе с ней.
 */
import { describe, expect, it } from 'vitest';
import * as E from '../engine';
import { CHAPTER_NUMBERS, loadChapter } from '../chapters';
import { LabKit } from '../kit';
import { LOGOS } from '../logos';
import { TUNE } from '../tune';
import type { Analysis, Deep, Graph, TuneKind } from '../types';
import { defaults, loadOld, mapStages, runOld, type TestLab } from './fixtures';

/**
 * Результат движка как простые данные: функции — меткой, блок главы (def) — его именем, ссылка на другой узел — его id.
 * Объекты старого движка живут в другом realm, поэтому сравниваем не их, а такую проекцию.
 */
function plain(v: unknown, top = true, seen = new WeakSet<object>()): unknown {
  if (typeof v === 'function') return '[fn]';
  if (!v || typeof v !== 'object') return v;
  if (seen.has(v)) return '[cycle]';
  if (Array.isArray(v)) return v.map((x) => plain(x, false, seen));
  const o = v as Record<string, unknown>;
  if (!top && 'def' in o && 'cfg' in o && 'id' in o) return `node:${String(o.id)}`;
  seen.add(v);
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) out[k] = k === 'def' ? (x as { name?: string } | undefined)?.name : plain(x, false, seen);
  seen.delete(v);
  return out;
}
const result = (r: Analysis) => ({
  d: plain(r.d),
  m: plain(r.m),
  warnings: plain(r.warnings),
  util: Object.fromEntries(Object.entries(r.nodes).map(([id, n]) => [id, n.util])),
  nodes: Object.fromEntries(Object.entries(r.nodes).map(([id, n]) => [id, plain(n)])),
  flows: plain(r.flows),
  edgeLoad: plain(r.edgeLoad),
  edgePass: plain(r.edgePass),
  graph: plain(r.graph),
});
const adapted = (a: ReturnType<typeof E.adapt>) => ({
  r: result(a.r),
  before: result(a.before),
  graph: plain(a.graph),
  changes: plain(a.changes),
  original: a.original,
  ok: a.ok,
  blockers: plain(a.blockers),
});

describe('общий код совпадает со старым', () => {
  it('TUNE, TARGET и LabKit', () => {
    const { E: O } = loadOld(1);
    expect(plain(TUNE)).toEqual(plain(O.TUNE));
    expect(E.TARGET).toBe(O.TARGET);
    // числа в тексте и склонения: те же ответы на разных числах
    const kit = runOld(['lab/kit.js']).LabKit as typeof LabKit;
    const samples = [0, 0.04, 1, 2, 4.5, 5, 11, 12, 21, 22, 25, 101, 1234.5, 12345, 1e6, 2.5e9];
    samples.forEach((v) => {
      expect([LabKit.num(v), LabKit.dec(v), LabKit.big(v)]).toEqual([kit.num(v), kit.dec(v), kit.big(v)]);
      [String(v), LabKit.num(v), LabKit.big(v)].forEach((t) =>
        expect([LabKit.times(t), LabKit.plural(t, 'шард', 'шарда', 'шардов')]).toEqual([kit.times(t), kit.plural(t, 'шард', 'шарда', 'шардов')]),
      );
    });
    expect(plain({ ...LabKit, tools: null })).toEqual(plain({ ...kit, tools: null }));
  });

  it('логотипы', () => {
    expect(Object.keys(LOGOS).length).toBeGreaterThan(0);
    expect(plain(LOGOS)).toEqual(plain(runOld(['lab/logos.js']).LOGOS));
  });
});

describe.each(CHAPTER_NUMBERS.map((n) => [`ch${n}`, n] as const))('%s: TS-движок считает как старый', { timeout: 60_000 }, (_d, n) => {
  const load = async () => ({ L: (await loadChapter(n)) as TestLab, old: loadOld(n) });

  it('настройки блоков, стрелки и контракт', async () => {
    const { L, old } = await load();
    expect(E.contract(L)).toEqual([...old.E.contract(old.L)]);
    Object.entries(L.blocks).forEach(([t, def]) => {
      const od = old.L.blocks[t];
      expect(plain(E.tuneOf(def))).toEqual(plain(old.E.tuneOf(od)));
      if (def.tune) TUNE[def.tune].forEach((f, i) => expect(plain(E.optsOf(f, def))).toEqual(plain(old.E.optsOf(old.E.TUNE[def.tune as TuneKind][i], od))));
      expect(E.linkTargets(L, t)).toEqual([...old.E.linkTargets(old.L, t)]);
    });
  });

  it('эталон каждого шага карты: refGraph, analyze и adapt с умолчаниями оценки', async () => {
    const { L, old } = await load();
    const { est, params, choices } = defaults(L);
    const deep: Deep = { params, choices };
    for (const stage of mapStages(L)) {
      const g = E.refGraph(L, stage);
      expect(plain(g)).toEqual(plain(old.E.refGraph(old.L, stage)));
      expect(result(E.analyze(L, g, est, deep, stage))).toEqual(result(old.E.analyze(old.L, old.E.refGraph(old.L, stage), est, deep, stage)));
      expect(adapted(E.adapt(L, stage, est, deep))).toEqual(adapted(old.E.adapt(old.L, stage, est, deep)));
    }
  });

  it('эталон под самым тяжёлым сценарием: подбор размеров, замены, ячейки, перегрузки', async () => {
    const { L, old } = await load();
    const { est, params, choices } = defaults(L);
    const heavy: Deep = { params: Object.assign({}, params, Object.fromEntries(L.scenario.map((x) => [x.id, x.stops[x.stops.length - 1]]))), choices };
    for (const stage of mapStages(L)) {
      expect(adapted(E.adapt(L, stage, est, heavy))).toEqual(adapted(old.E.adapt(old.L, stage, est, heavy)));
      // без подгонки: книжная схема под пиком (тексты перегрузки, пределы)
      expect(result(E.analyze(L, E.refGraph(L, stage), est, heavy, stage))).toEqual(result(old.E.analyze(old.L, old.E.refGraph(old.L, stage), est, heavy, stage)));
    }
  });

  it('каждый блок палитры поверх эталона: addBlock и причины простоя', async () => {
    const { L, old } = await load();
    const { est, params, choices } = defaults(L);
    const deep: Deep = { params, choices };
    const stages = mapStages(L);
    const stage = stages[stages.length - 1];
    // пустая карта и эталон без стрелок: «не начинается», «простаивает»
    const empty: Graph = { nodes: [], edges: [] };
    expect(result(E.analyze(L, empty, est, deep, stage))).toEqual(result(old.E.analyze(old.L, empty, est, deep, stage)));
    const bare = { nodes: E.refGraph(L, stage).nodes, edges: [] };
    expect(result(E.analyze(L, bare, est, deep, stage))).toEqual(result(old.E.analyze(old.L, bare, est, deep, stage)));
    for (const t of Object.keys(L.blocks)) {
      const a = E.addBlock(L, E.refGraph(L, stage), t, [0, 0]),
        b = old.E.addBlock(old.L, old.E.refGraph(old.L, stage), t, [0, 0]);
      expect(plain(a)).toEqual(plain(b));
      expect(result(E.analyze(L, a.graph, est, deep, stage))).toEqual(result(old.E.analyze(old.L, b.graph, est, deep, stage)));
    }
  });

  it('каждый вариант каждой настройки блоков под тяжёлым сценарием: shedding, L4/L7, acks, RF, quorum, L1…', async () => {
    const { L, old } = await load();
    const { est, params, choices } = defaults(L);
    const heavy: Deep = { params: Object.assign({}, params, Object.fromEntries(L.scenario.map((x) => [x.id, x.stops[x.stops.length - 1]]))), choices };
    const stages = mapStages(L);
    const stage = stages[stages.length - 1];
    for (const [t, def] of Object.entries(L.blocks)) {
      if (!def.tune) continue;
      // блок из эталона, а если его там нет — добавленный со своими стрелками
      let g = E.refGraph(L, stage);
      if (!g.nodes.some((x) => x.type === t)) g = E.addBlock(L, g, t, [0, 0]).graph;
      const id = (g.nodes.find((x) => x.type === t) as Graph['nodes'][number]).id;
      for (const f of TUNE[def.tune]) {
        for (const o of E.optsOf(f, def)) {
          const v = typeof o === 'object' ? o.v : o;
          const g2: Graph = { nodes: g.nodes.map((x) => (x.id === id ? { ...x, cfg: { ...x.cfg, [f.id]: v } } : x)), edges: g.edges };
          expect(result(E.analyze(L, g2, est, heavy, stage)), `${t}.${f.id} = ${v}`).toEqual(result(old.E.analyze(old.L, g2, est, heavy, stage)));
        }
      }
    }
  });
});

