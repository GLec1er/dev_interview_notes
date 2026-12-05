/**
 * Общие мелочи глав: формат чисел в тексте, одинаковые шаги и цели, помощники модели.
 * Главы получают их как `window.LabKit` (public/sd-lab/lab/kit.js собирается из этого файла, см. vite.config.ts).
 */
import type { Analysis, AnalyzeCtx, FlowResult, NodeState } from './types';

// Числа в тексте: разряды пробелами, дробь через запятую.
export const num = (v: number) => Math.round(v).toLocaleString('ru-RU');
export const dec = (v: number) => String(+v.toFixed(1)).replace('.', ',');
export const big = (v: number) =>
  v >= 1e9 ? dec(v / 1e9) + ' млрд' : v >= 1e6 ? dec(v / 1e6) + ' млн' : v >= 1e4 ? num(v / 1e3) + ' тыс.' : v >= 10 ? num(v) : dec(v);

const lastInt = (t: string) => parseInt((t.replace(/\s/g, '').match(/\d+$/) || ['5'])[0], 10);

// «в 2 раза», «в 2,5 раза», «в 5 раз», «в 22 раза», «в 3 млн раз»: слово подбирается по уже отформатированному числу.
export const times = (text: string | number) => {
  const t = String(text),
    k = lastInt(t);
  const word = /[а-яё.]$/i.test(t)
    ? 'раз'
    : /[,.]\d+$/.test(t)
      ? 'раза'
      : k % 10 >= 2 && k % 10 <= 4 && (k % 100 < 12 || k % 100 > 14)
        ? 'раза'
        : 'раз';
  return `${t} ${word}`;
};

// Слово по числу: plural('192', 'партиция', 'партиции', 'партиций') → «192 партиции». Число уже отформатировано;
// после «тыс.», «млн» и дробей идёт форма для многих («1,5 млн серверов»).
export const plural = (text: string | number, one: string, few: string, many: string) => {
  const t = String(text);
  if (/[а-яё.]$/i.test(t) || /[,.]\d+$/.test(t)) return `${t} ${/[,.]\d+$/.test(t) && !/[а-яё]/i.test(t) ? few : many}`;
  const k = lastInt(t),
    d = k % 10,
    h = k % 100;
  return `${t} ${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
};

// Последний шаг и первая цель карты одинаковы во всех главах.
export const STEP_SUM = { id: 'sum', title: 'Итог', sub: 'рассказ для интервью', kind: 'sum', tag: '~5 мин', guide: 'Перескажи решение по шагам и ответь на вопросы для повторения.' };
export const GOAL_LOAD = { text: 'Нагрузка выдерживается', check: (r: Analysis) => r.m.served >= 1 && r.m.maxU <= 0.9 };
export const REVISIT = 'Решение верно, пока верны требования. Новое FR может поменять NFR, и тогда пересматривается архитектура. Примеры ниже.';
export const API_MORE = 'Для интервью хватает таблиц выше. Ниже то, что добавляют, когда растут требования.';

// Помощники для model(ctx) и rules(ctx) главы: найти блоки по типу, добавить нагрузку потоку, повесить значок.
export function tools(ctx: Pick<AnalyzeCtx, 'nodes' | 'flows'>) {
  const { nodes, flows } = ctx;
  const all = Object.values(nodes),
    of = (t: string) => all.filter((n) => n.type === t);
  const F = (id: string) => flows.find((f) => f.id === id) as FlowResult,
    ok = (id: string) => F(id).ok;
  const badge = (n: NodeState | undefined, icon: string, title: string) => n && n.badges.push({ icon, title });
  const addLoad = (n: NodeState | undefined, fid: string, x: number) => {
    if (!n || !x) return;
    n.load += x;
    n.flows[fid] = (n.flows[fid] || 0) + x;
    if (F(fid).write) n.wload += x;
  };
  const scale = (n: NodeState | undefined, fid: string, m: number) => n && addLoad(n, fid, (n.flows[fid] || 0) * (m - 1));
  const via = (f: FlowResult, t: string) => f.ok && f.path.some((x) => nodes[x.id].type === t);
  return { all, of, F, ok, badge, addLoad, scale, via };
}

export const LabKit = { num, dec, big, times, plural, STEP_SUM, GOAL_LOAD, REVISIT, API_MORE, tools };
