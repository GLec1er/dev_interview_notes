/** Что изменится, если добавить блок: сравнение двух расчётов коротко, чипами «лучше / хуже». */
import type { Analysis } from '../../types';
import { fmt, ms, money } from '../format';
import type { UiLab } from '../labTypes';

export type Effect = [text: string, good: boolean];

export const effects = (L: UiLab, stage: string, a: Analysis, b: Analysis): Effect[] => {
  const chips: Effect[] = [];
  const lat = (r: Analysis, id: string) => {
    const f = r.flows.find((x) => x.id === id);
    return f && f.ok ? f.lat : null;
  };
  const dS = b.m.served - a.m.served;
  if (Math.abs(dS) > 0.005)
    chips.push([`выдерживаем ${dS > 0 ? '+' : '−'}${Math.round(Math.abs(dS) * 100)}%`, dS > 0]);
  L.kpiFlows.forEach(({ id, label }) => {
    const x = lat(a, id),
      y = lat(b, id),
      l = label.toLowerCase();
    if (x != null && y != null && Math.abs(y - x) >= 5)
      chips.push([`${l} ${y > x ? '+' : '−'}${ms(Math.abs(y - x))}`, y < x]);
    if (x == null && y != null) chips.push([`${l}: поток заработал`, true]);
  });
  if (stage === 'deep')
    L.metrics.forEach((k) => {
      const x = Number(a.m[k.id]) || 0,
        y = Number(b.m[k.id]) || 0;
      if (Math.abs(y - x) >= 1)
        chips.push([
          `${k.label.toLowerCase()} ${y > x ? '+' : '−'}${x ? Math.round((Math.abs(y - x) / x) * 100) + '%' : fmt(y - x)}`,
          y < x,
        ]);
    });
  const dC = b.m.cost - a.m.cost,
    dX = b.m.cx - a.m.cx;
  if (Math.abs(dC) >= 50) chips.push([`цена ${dC > 0 ? '+' : '−'}${money(Math.abs(dC))}`, dC < 0]);
  if (Math.abs(dX) >= 0.2)
    chips.push([
      `сложность ${dX > 0 ? '+' : '−'}${Math.abs(dX).toFixed(1).replace('.', ',')}`,
      dX < 0,
    ]);
  return chips;
};
