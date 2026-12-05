/**
 * Геометрия карты без DOM: прямоугольники блоков, концы стрелок, свободное место для нового блока,
 * раздвигание наехавших блоков и автораскладка по слоям потоков. Всё в координатах доски (до зума).
 */
import type { Graph } from '../../types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export type Rects = Map<string, Rect>;

/** Размер блока, пока его не измерили (раскрытый кластер выше и шире). */
export const NODE_W = 184;
export const NODE_WIDE = 232;
export const NODE_H = 112;
export const GAP = 16;
export const GRID = 10;

export const snap = (v: number) => Math.round(v / GRID) * GRID;

export const rectOf = (rects: Rects, n: { id: string; x: number; y: number }): Rect =>
  rects.get(n.id) || { x: n.x, y: n.y, w: NODE_W, h: NODE_H };

/** Точка на краю прямоугольника по направлению к (tx, ty), с отступом pad. */
export const clip = (r: Rect, tx: number, ty: number, pad: number): [number, number] => {
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2,
    dx = tx - cx || 1e-6,
    dy = ty - cy || 1e-6;
  const s = Math.min(Math.abs((r.w / 2 + pad) / dx), Math.abs((r.h / 2 + pad) / dy));
  return [cx + dx * s, cy + dy * s];
};

/** Плавная кривая: изгиб вдоль более длинной оси. */
export const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const dx = x2 - x1,
    dy = y2 - y1,
    h = Math.abs(dx) >= Math.abs(dy);
  const c1 = h ? [x1 + dx * 0.45, y1] : [x1, y1 + dy * 0.45],
    c2 = h ? [x2 - dx * 0.45, y2] : [x2, y2 - dy * 0.45];
  return `M${x1},${y1} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${x2},${y2}`;
};

/** Середина кубической кривой (t = 0,5): там ставим подпись и кнопку удаления. */
export const curveMid = (x1: number, y1: number, x2: number, y2: number): [number, number] => {
  const dx = x2 - x1,
    dy = y2 - y1,
    h = Math.abs(dx) >= Math.abs(dy);
  const c1 = h ? [x1 + dx * 0.45, y1] : [x1, y1 + dy * 0.45],
    c2 = h ? [x2 - dx * 0.45, y2] : [x2, y2 - dy * 0.45];
  return [(x1 + 3 * c1[0] + 3 * c2[0] + x2) / 8, (y1 + 3 * c1[1] + 3 * c2[1] + y2) / 8];
};

/** Концы стрелки между двумя блоками и нормаль для параллельных линий потоков. */
export const edgeEnds = (a: Rect, b: Rect) => {
  const [x1, y1] = clip(a, b.x + b.w / 2, b.y + b.h / 2, 3),
    [x2, y2] = clip(b, a.x + a.w / 2, a.y + a.h / 2, 8);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  return { x1, y1, x2, y2, len, nx: -(y2 - y1) / len, ny: (x2 - x1) / len };
};

export const hits = (a: Rect, b: Rect, gap = GAP) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Свободное место рядом с желаемой точкой: сначала ровно туда, потом всё дальше вправо-влево и ниже. */
export const freePos = (
  rects: Rect[],
  [x, y]: [number, number],
  maxW = Infinity,
): [number, number] => {
  const NEW = { w: NODE_WIDE, h: 200 };
  for (let i = 0; i < 400; i++) {
    const k = i % 10,
      dx = ((k + 1) >> 1) * 60 * (k % 2 ? 1 : -1);
    const c = {
      x: Math.max(0, Math.min(x + dx, maxW - NEW.w)),
      y: Math.max(0, y + Math.floor(i / 10) * 40),
      ...NEW,
    };
    if (!rects.some((r) => hits(c, r))) return [snap(c.x), snap(c.y)];
  }
  return [snap(x), snap(y)];
};

/**
 * Раскрытые блоки могли наехать на соседей: сдвигаем нижний вниз. Возвращает новые координаты только
 * изменившихся блоков (пусто — раскладка уже без пересечений, её не трогаем).
 */
export const unclutter = (graph: Graph, rects: Rects): Map<string, { x: number; y: number }> => {
  const moved = new Map<string, { x: number; y: number }>();
  const list = graph.nodes
    .map((n) => ({ id: n.id, r: { ...rectOf(rects, n) } }))
    .sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x);
  for (let pass = 0; pass < 5; pass++) {
    let any = false;
    list.forEach((a, i) =>
      list.slice(i + 1).forEach((b) => {
        if (!hits(a.r, b.r)) return;
        b.r.y = snap(a.r.y + a.r.h + GAP + 6);
        moved.set(b.id, { x: b.r.x, y: b.r.y });
        any = true;
      }),
    );
    if (!any) break;
  }
  return moved;
};

/**
 * Автораскладка «слева направо по ходу запроса»: слой блока — длина самого длинного пути к нему от входов
 * (блоков без входящих стрелок). Внутри слоя блоки идут в порядке средней позиции предков, чтобы стрелки
 * меньше пересекались. Блоки без стрелок уходят в отдельную колонку справа.
 */
export const autoLayout = (graph: Graph, rects: Rects): Map<string, { x: number; y: number }> => {
  const ids = graph.nodes.map((n) => n.id);
  const ins = new Map(ids.map((id) => [id, [] as string[]])),
    outs = new Map(ids.map((id) => [id, [] as string[]]));
  graph.edges.forEach((e) => {
    if (!ins.has(e.to) || !outs.has(e.from)) return;
    ins.get(e.to)!.push(e.from);
    outs.get(e.from)!.push(e.to);
  });
  const layer = new Map<string, number>();
  const linked = new Set(graph.edges.flatMap((e) => [e.from, e.to]));
  // Длиннейший путь с защитой от циклов: не глубже числа блоков.
  const roots = ids.filter((id) => linked.has(id) && !ins.get(id)!.length);
  const queue = (roots.length ? roots : ids.filter((id) => linked.has(id)).slice(0, 1)).map(
    (id) => [id, 0] as [string, number],
  );
  while (queue.length) {
    const [id, l] = queue.shift()!;
    if ((layer.get(id) ?? -1) >= l || l > ids.length) continue;
    layer.set(id, l);
    outs.get(id)!.forEach((to) => queue.push([to, l + 1]));
  }
  ids.filter((id) => linked.has(id) && !layer.has(id)).forEach((id) => layer.set(id, 0));
  const maxL = Math.max(0, ...layer.values());
  ids.filter((id) => !linked.has(id)).forEach((id) => layer.set(id, maxL + 1));

  const cols: string[][] = [];
  ids.forEach((id) => (cols[layer.get(id)!] ||= []).push(id));
  const pos = new Map<string, { x: number; y: number }>();
  const COL = NODE_WIDE + 90;
  cols.forEach((col, l) => {
    if (!col) return;
    const order = col
      .map((id) => {
        const ys = ins
          .get(id)!
          .map((p) => pos.get(p)?.y)
          .filter((v): v is number => v != null);
        return { id, k: ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : Infinity };
      })
      .sort((a, b) => a.k - b.k);
    let y = 20;
    order.forEach(({ id }) => {
      const h = rects.get(id)?.h ?? NODE_H;
      pos.set(id, { x: snap(20 + l * COL), y: snap(y) });
      y += h + GAP * 2;
    });
  });
  return pos;
};

/** Где кончаются блоки: доска не должна их обрезать. */
export const contentBox = (
  graph: Pick<Graph, 'nodes'>,
  rects: Rects,
  min: { w: number; h: number },
) => {
  let w = min.w,
    h = min.h;
  graph.nodes.forEach((n) => {
    const r = rectOf(rects, n);
    w = Math.max(w, r.x + r.w + 40);
    h = Math.max(h, r.y + r.h + 40);
  });
  return { w, h };
};
