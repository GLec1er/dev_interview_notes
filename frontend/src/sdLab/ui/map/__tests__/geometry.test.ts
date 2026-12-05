// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Graph } from '../../../types';
import { GAP, NODE_H, NODE_W, autoLayout, contentBox, freePos, hits, unclutter } from '../geometry';
import type { Rect, Rects } from '../geometry';

const node = (id: string, x = 0, y = 0) => ({ id, type: id, x, y });
const rectsOf = (g: Graph, h = NODE_H): Rects =>
  new Map(g.nodes.map((n) => [n.id, { x: n.x, y: n.y, w: NODE_W, h }]));

describe('autoLayout', () => {
  const g: Graph = {
    nodes: [node('db'), node('client'), node('svc'), node('gw'), node('cache'), node('lonely')],
    edges: [
      { from: 'client', to: 'gw' },
      { from: 'gw', to: 'svc' },
      { from: 'svc', to: 'db' },
      { from: 'svc', to: 'cache' },
      { from: 'gw', to: 'db' }, // короткий путь не тянет db влево: слой по длиннейшему
    ],
  };
  const pos = autoLayout(g, new Map());
  const col = (id: string) => pos.get(id)!.x;

  it('раскладывает слева направо по ходу запроса (длиннейший путь)', () => {
    expect(col('client')).toBeLessThan(col('gw'));
    expect(col('gw')).toBeLessThan(col('svc'));
    expect(col('svc')).toBeLessThan(col('db'));
    expect(col('db')).toBe(col('cache'));
  });

  it('неподключённые блоки уходят в отдельную колонку справа', () => {
    expect(col('lonely')).toBeGreaterThan(col('db'));
  });

  it('блоки одной колонки не наезжают друг на друга', () => {
    const a = pos.get('db')!,
      b = pos.get('cache')!;
    expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(NODE_H + GAP);
  });

  it('цикл не зацикливает раскладку', () => {
    const cyc: Graph = {
      nodes: [node('a'), node('b'), node('c')],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'a' },
      ],
    };
    const p = autoLayout(cyc, new Map());
    expect([...p.keys()].sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('unclutter', () => {
  it('сдвигает вниз блок, на который наехал раскрытый сосед, и не трогает остальные', () => {
    const g: Graph = {
      nodes: [node('a', 0, 0), node('b', 0, 130), node('far', 600, 0)],
      edges: [],
    };
    const rects = rectsOf(g);
    rects.set('a', { ...rects.get('a')!, h: 260 }); // кластер раскрылся
    const moved = unclutter(g, rects);
    expect([...moved.keys()]).toEqual(['b']);
    const b: Rect = { ...rects.get('b')!, ...moved.get('b')! };
    expect(hits(rects.get('a')!, b)).toBe(false);
  });

  it('раскладка без пересечений возвращается пустой', () => {
    const g: Graph = { nodes: [node('a', 0, 0), node('b', 0, 200)], edges: [] };
    expect(unclutter(g, rectsOf(g)).size).toBe(0);
  });
});

describe('freePos', () => {
  it('находит место рядом с желаемым, не пересекая блоки, и не выходит за ширину доски', () => {
    const taken: Rect[] = [
      { x: 0, y: 0, w: NODE_W, h: NODE_H },
      { x: 220, y: 0, w: NODE_W, h: NODE_H },
    ];
    const [x, y] = freePos(taken, [0, 0], 700);
    const placed = { x, y, w: NODE_W, h: NODE_H };
    expect(taken.some((r) => hits(placed, r))).toBe(false);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + NODE_W).toBeLessThanOrEqual(700);
  });
});

describe('contentBox', () => {
  it('не меньше минимального размера и охватывает все блоки', () => {
    const g = { nodes: [node('a', 900, 700)] };
    const box = contentBox(g, rectsOf({ ...g, edges: [] }), { w: 800, h: 500 });
    expect(box.w).toBeGreaterThanOrEqual(900 + NODE_W);
    expect(box.h).toBeGreaterThanOrEqual(700 + NODE_H);
    expect(contentBox({ nodes: [] }, new Map(), { w: 800, h: 500 })).toMatchObject({
      w: 800,
      h: 500,
    });
  });
});
