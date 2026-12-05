/**
 * Данные шага «Итог» (перенос `sumData`/`sumText` из `public/sd-lab/lab/lab.js`): итог собирается из того, что
 * ученик сделал — схема, решения, сценарий — и сравнивается с эталоном под тот же сценарий.
 */
import { tuneOf } from '../../tune';
import type { Analysis, FlowResult, Graph } from '../../types';
import { fmt, tidy } from '../format';
import type { LabApi } from '../useLab';
import type { SummaryX, UiLab } from '../labTypes';

/** Поток, который глава считает главным (плитка задержки, строка таблицы «против эталона»). */
export const mainFlowOf = (L: UiLab) =>
  L.kpiFlows.find((f) => f.id === L.mainFlow) || L.kpiFlows[L.kpiFlows.length - 1];

const LB_ALG: Record<string, string> = {
  rr: 'round robin',
  least: 'least connections',
  hash: 'IP hash',
};

export interface SummaryData {
  r: Analysis;
  ref: ReturnType<LabApi['refFor']>;
  x: SummaryX;
  script: { step: string; min: number; text: string }[];
  /** Имена блоков на схеме ученика и в эталоне (без повторов). */
  mine: string[];
  theirs: string[];
  onlyMine: string[];
  onlyRef: string[];
}

export const buildSummary = ({
  L,
  st,
  analyze,
  refFor,
}: Pick<LabApi, 'L' | 'st' | 'analyze' | 'refFor'>): SummaryData => {
  const S = L.summary,
    r = analyze('deep'),
    ref = refFor('deep'),
    c = st.deep.choices;
  const has = (t: string) => st.graph.nodes.some((n) => n.type === t);
  const cfgOf = (t: string) => {
    const n = st.graph.nodes.find((q) => q.type === t);
    return n && L.blocks[t] ? tuneOf(L.blocks[t], n.cfg) : undefined;
  };
  const rc = cfgOf(S.db),
    main = mainFlowOf(L),
    book = r.flows.find((f) => f.id === main.id);
  const choice = (key: string) => {
    const p = L.problems.find((q) => q.key === key)!;
    const opts = p.options || [];
    const o = opts.find((v) => v.v === c[key]) || opts[0];
    return { p, o, ok: (p.best || []).includes(o.v), say: (S.says[key] || {})[o.v] || p.say };
  };
  const names = (g: Graph) =>
    [...new Set(g.nodes.map((n) => L.blocks[n.type]?.name).filter(Boolean))] as string[];
  const mine = names(st.graph),
    theirs = names(ref.graph);
  const lbC = L.blocks.lb ? cfgOf('lb') : undefined;
  const x: SummaryX = {
    d: r.d,
    r,
    choice,
    has,
    fmt,
    cfgOf,
    lb: lbC ? `${lbC.layer === 'l7' ? 'L7' : 'L4'}, ${LB_ALG[String(lbC.alg)] ?? lbC.alg}` : '',
    shards: rc ? Number(rc.shards) || 1 : 1,
    rc,
    bookLat: book && book.ok ? book.lat : 0,
    extras: mine.filter((n) => !S.core.includes(n)),
  };
  return {
    r,
    ref,
    x,
    script: S.script(x),
    mine,
    theirs,
    onlyMine: mine.filter((n) => !theirs.includes(n)),
    onlyRef: theirs.filter((n) => !mine.includes(n)),
  };
};

/** Задержка главного потока или «—», если поток не доходит до данных. */
export const mainLatency = (L: UiLab, r: Analysis): number | null => {
  const f: FlowResult | undefined = r.flows.find((q) => q.id === mainFlowOf(L).id);
  return f && f.ok ? f.lat : null;
};

/** Конспект для «Скопировать конспект»: рассказ, компромиссы и частые ошибки в Markdown. */
export const summaryMarkdown = (L: UiLab, script: SummaryData['script']) => {
  const S = L.summary;
  return [
    `# Глава ${L.n}. ${L.title}`,
    '',
    '## Рассказ',
    ...script.map((s, i) => `${i + 1}. **${s.step}.** ${s.text}`),
    '',
    '## Компромиссы',
    ...S.tradeoffs.map((t) => `- **${t.pick}** вместо ${t.alt}: ${t.why}`),
    '',
    '## Частые ошибки',
    ...S.pitfalls.map((t) => `- ${t}`),
  ]
    .map(tidy)
    .join('\n');
};
