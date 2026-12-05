/**
 * Доска: пан и зум (Ctrl/⌘ + колесо, щипок, кнопки), перетаскивание блоков (и группы выделенных), рамка
 * выделения с Shift, стрелки от кружка на краю блока, выбор и удаление стрелок, клавиатура, миникарта.
 * Позиции во время перетаскивания живут здесь и уходят наверх одним коммитом на отпускание: расчёт движка
 * от координат не зависит и не пересчитывается на каждое движение мыши.
 */
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { CSSProperties, Ref } from 'react';
import { Box } from '@mui/material';
import { Close } from '@mui/icons-material';
import { useTokens } from '../../../theme/tokens';
import type { Analysis, Edge, Graph } from '../../types';
import { fmt } from '../format';
import type { UiBlock } from '../labTypes';
import { BlockNode } from './BlockNode';
import {
  NODE_H,
  NODE_W,
  contentBox,
  curve,
  curveMid,
  edgeEnds,
  hits,
  snap,
  unclutter,
} from './geometry';
import type { Rect, Rects } from './geometry';
import { boardSx } from './mapStyles';
import { Minimap } from './Minimap';

export interface View {
  x: number;
  y: number;
  k: number;
}
export interface BoardHandle {
  fit: () => void;
  zoomBy: (f: number) => void;
  reset100: () => void;
  /** Координаты доски под точкой экрана, если точка над доской. */
  toWorld: (clientX: number, clientY: number) => [number, number] | null;
  /** Центр видимой части доски: туда ставим блок, добавленный кнопкой. */
  center: () => [number, number];
  focusNode: (id: string) => void;
  rects: () => Rects;
}

interface Props {
  ref?: Ref<BoardHandle>;
  graph: Graph;
  r: Analysis;
  unit: string;
  min: { w: number; h: number };
  colorOf: (b: UiBlock) => string;
  selected: Set<string>;
  selEdge: number | null;
  show: string | null;
  full: boolean;
  canLink: (a: string, b: string) => boolean;
  edgeTitle: (e: Edge) => string;
  onSelect: (ids: string[], mode?: 'set' | 'add' | 'toggle') => void;
  onSelectEdge: (i: number | null) => void;
  onMove: (pos: Map<string, { x: number; y: number }>, opts?: { silent?: boolean }) => void;
  onLink: (from: string, to: string) => void;
  onDelete: (ids: string[]) => void;
  onDeleteEdge: (i: number) => void;
  onOpen: (id: string) => void;
  onContext: (id: string, x: number, y: number) => void;
  onHint: (text: string | null) => void;
}

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const Z_MIN = 0.2, // на телефоне эталон из 8–12 блоков должен влезать целиком
  Z_MAX = 2.5;

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; v: View; moved: boolean }
  | {
      kind: 'drag';
      ids: string[];
      sx: number;
      sy: number;
      orig: Map<string, { x: number; y: number }>;
      moved: boolean;
      id: string;
    }
  | { kind: 'link'; from: string; moved: boolean }
  | { kind: 'marquee'; sx: number; sy: number; base: string[] }
  | null;

export const Board = ({ ref, ...p }: Props) => {
  const { graph, r, unit, min, colorOf, selected, selEdge, show, full, canLink, edgeTitle } = p;
  const tokens = useTokens();
  const { c } = tokens;
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  const [size, setSize] = useState({ w: 800, h: 560 });
  const [drag, setDrag] = useState<Map<string, { x: number; y: number }> | null>(null);
  const [temp, setTemp] = useState<[number, number, number, number] | null>(null);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [panning, setPanning] = useState(false);
  const gesture = useRef<Gesture>(null);
  const pointers = useRef(new Map<number, [number, number]>());
  const pinch = useRef<{ d: number; v: View; cx: number; cy: number } | null>(null);
  const [rects, setRects] = useState<Rects>(new Map());
  const rectsRef = useRef(rects);
  // Обработчики жестов и fit() читают актуальные вид и размеры через ref, не пересоздаваясь.
  useLayoutEffect(() => {
    viewRef.current = view;
    rectsRef.current = rects;
  }, [view, rects]);
  const motion = !reduceMotion();

  // Узлы с учётом перетаскивания.
  // Неперетаскиваемые узлы остаются теми же объектами, поэтому memo-блоки не перерисовываются.
  const nodes = graph.nodes.map((n) => (drag?.has(n.id) ? { ...n, ...drag.get(n.id)! } : n));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const typeOf = (id: string) => byId.get(id)?.type;

  // Размер рамки.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Меряем блоки после каждой отрисовки: высота зависит от кластера и подписи «не подключён».
  // Без списка зависимостей намеренно; если размеры не изменились, setRects отдаёт тот же Map и цикла нет.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = box.current;
    // Скрытая доска (свёрнутая вкладка, display: none у предка) меряет нули: не трогаем размеры, иначе
    // раздвижка решит, что все блоки наехали друг на друга, и переставит схему.
    if (!el || !el.offsetWidth) return;
    const next: Rects = new Map();
    el.querySelectorAll<HTMLElement>('.sdn').forEach((n) => {
      if (!n.offsetWidth) return;
      next.set(n.dataset.id!, {
        x: n.offsetLeft,
        y: n.offsetTop,
        w: n.offsetWidth,
        h: n.offsetHeight,
      });
    });
    const same = (prev: Rects) =>
      prev.size === next.size &&
      [...next].every(([id, a]) => {
        const b = prev.get(id);
        return b && b.x === a.x && b.y === a.y && b.w === a.w && b.h === a.h;
      });
    setRects((prev) => (same(prev) ? prev : next));
  });

  // Раскрытый кластер мог наехать на соседа: раздвигаем (не во время перетаскивания).
  useEffect(() => {
    if (drag || !rects.size) return;
    const moved = unclutter(graph, rects);
    if (moved.size) p.onMove(moved, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- реагируем только на новые размеры блоков
  }, [rects]);

  const world = contentBox({ nodes }, rects, min);

  const fitTo = (maxK: number) => {
    const el = box.current;
    if (!el) return;
    const R = rectsRef.current;
    const list = graph.nodes.map((n) => R.get(n.id) || { x: n.x, y: n.y, w: NODE_W, h: NODE_H });
    const bb = list.length
      ? {
          x: Math.min(...list.map((q) => q.x)) - 30,
          y: Math.min(...list.map((q) => q.y)) - 30,
          r: Math.max(...list.map((q) => q.x + q.w)) + 40,
          b: Math.max(...list.map((q) => q.y + q.h)) + 30,
        }
      : { x: 0, y: 0, r: min.w, b: min.h };
    const W = el.clientWidth,
      H = el.clientHeight;
    const k = Math.max(Z_MIN, Math.min(maxK, W / (bb.r - bb.x), H / (bb.b - bb.y)));
    setView({
      k,
      x: (W - (bb.r - bb.x) * k) / 2 - bb.x * k,
      y: (H - (bb.b - bb.y) * k) / 2 - bb.y * k,
    });
  };
  const fitLater = useEffectEvent((k: number) => fitTo(k));

  // Первая раскладка и смена режима: вписываем схему.
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && rects.size === graph.nodes.length) {
      fitted.current = true;
      fitLater(1);
    }
  }, [rects, graph.nodes.length]);
  useEffect(() => {
    const t = setTimeout(() => fitLater(full ? 1.4 : 1), 30);
    return () => clearTimeout(t);
  }, [full]);

  const zoomAt = (f: number, cx: number, cy: number) =>
    setView((v) => {
      const k = Math.max(Z_MIN, Math.min(Z_MAX, v.k * f));
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
    });

  const toLocal = (e: { clientX: number; clientY: number }) => {
    const b = box.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as [number, number];
  };
  const toWorldPt = (e: { clientX: number; clientY: number }) => {
    const [lx, ly] = toLocal(e),
      v = viewRef.current;
    return [(lx - v.x) / v.k, (ly - v.y) / v.k] as [number, number];
  };

  useImperativeHandle(ref, () => ({
    fit: () => fitTo(full ? 1.4 : 1),
    zoomBy: (f) =>
      zoomAt(f, (box.current?.clientWidth || 0) / 2, (box.current?.clientHeight || 0) / 2),
    reset100: () => setView((v) => ({ ...v, k: 1 })),
    toWorld: (x, y) => {
      const b = box.current?.getBoundingClientRect();
      if (!b || x < b.left || x > b.right || y < b.top || y > b.bottom) return null;
      return toWorldPt({ clientX: x, clientY: y });
    },
    center: () => {
      const v = viewRef.current,
        el = box.current;
      return [
        snap((el!.clientWidth / 2 - v.x) / v.k - NODE_W / 2),
        snap((el!.clientHeight / 2 - v.y) / v.k - NODE_H / 2),
      ];
    },
    focusNode: (id) =>
      box.current
        ?.querySelector<HTMLElement>(`.sdn[data-id="${id}"]`)
        ?.focus({ preventScroll: true }),
    rects: () => rectsRef.current,
  }));

  const onWheel = useEffectEvent((e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const [lx, ly] = toLocal(e);
      zoomAt(Math.exp(-e.deltaY * 0.0022), lx, ly);
    } else if (full) {
      e.preventDefault();
      setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    }
  });
  // Колесо: Ctrl/⌘ или щипок трекпада — зум у курсора; во весь экран обычное колесо двигает доску,
  // на странице — прокручивает страницу, чтобы карта не ловила прокрутку.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const h = (e: WheelEvent) => onWheel(e);
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  // Во время протягивания стрелки: куда можно вести (can), а куда нельзя ни в одну сторону (cant).
  const markMap = new Map<string, 'can' | 'cant'>();
  if (linkFrom) {
    const a = typeOf(linkFrom)!;
    nodes.forEach((n) => {
      if (n.id === linkFrom) return;
      if (canLink(a, n.type)) markMap.set(n.id, 'can');
      else if (!canLink(n.type, a)) markMap.set(n.id, 'cant');
    });
  }

  const finishLink = (from: string, to: string | undefined) => {
    setTemp(null);
    setLinkFrom(null);
    p.onHint(null);
    if (to && to !== from) p.onLink(from, to);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button > 1) return;
    const t = e.target as HTMLElement;
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.current.size === 2) {
      // Щипок двумя пальцами: зум вокруг середины.
      const [a, b] = [...pointers.current.values()];
      const [cx, cy] = toLocal({ clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 });
      pinch.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), v: viewRef.current, cx, cy };
      gesture.current = null;
      setDrag(null);
      return;
    }
    if (t.closest('[data-del]') || t.closest('.edel')) return;
    const nodeEl = t.closest<HTMLElement>('.sdn');
    box.current?.setPointerCapture(e.pointerId);
    if (linkFrom && nodeEl) {
      finishLink(linkFrom, nodeEl.dataset.id);
      return;
    }
    if (t.closest('[data-port]') && nodeEl) {
      e.preventDefault();
      const id = nodeEl.dataset.id!;
      gesture.current = { kind: 'link', from: id, moved: false };
      setLinkFrom(id);
      return;
    }
    if (nodeEl && e.button === 0) {
      e.preventDefault();
      nodeEl.focus({ preventScroll: true });
      const id = nodeEl.dataset.id!;
      let ids = [...selected];
      if (e.shiftKey || e.metaKey) {
        p.onSelect([id], 'toggle');
        ids = selected.has(id) ? ids.filter((x) => x !== id) : [...ids, id];
      } else if (!selected.has(id)) ids = [id];
      const [sx, sy] = toWorldPt(e);
      gesture.current = {
        kind: 'drag',
        id,
        ids,
        sx,
        sy,
        moved: false,
        orig: new Map(ids.map((x) => [x, { x: byId.get(x)!.x, y: byId.get(x)!.y }])),
      };
      return;
    }
    const edgeEl = t.closest<SVGGElement>('.sde');
    if (edgeEl) {
      const i = Number(edgeEl.dataset.e);
      p.onSelectEdge(i);
      p.onHint(edgeTitle(graph.edges[i]) + ' Delete или × удаляет стрелку.');
      return;
    }
    // Пустое место: Shift — рамка выделения, иначе перетаскивание доски.
    setLinkFrom(null);
    setTemp(null);
    if (e.shiftKey) {
      const [sx, sy] = toWorldPt(e);
      gesture.current = { kind: 'marquee', sx, sy, base: [...selected] };
      return;
    }
    gesture.current = {
      kind: 'pan',
      sx: e.clientX,
      sy: e.clientY,
      v: viewRef.current,
      moved: false,
    };
    setPanning(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId))
      pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]),
        P = pinch.current;
      const k = Math.max(Z_MIN, Math.min(Z_MAX, (P.v.k * d) / P.d));
      setView({
        k,
        x: P.cx - ((P.cx - P.v.x) * k) / P.v.k,
        y: P.cy - ((P.cy - P.v.y) * k) / P.v.k,
      });
      return;
    }
    const g = gesture.current;
    if (linkFrom && !g) {
      // стрелка начата кликом по кружку: тянем за курсором
      const a = rectsRef.current.get(linkFrom);
      if (a) {
        const [x, y] = toWorldPt(e);
        setTemp([a.x + a.w, a.y + a.h / 2, x, y]);
      }
      return;
    }
    if (!g) return;
    if (g.kind === 'pan') {
      const dx = e.clientX - g.sx,
        dy = e.clientY - g.sy;
      if (Math.hypot(dx, dy) > 3) g.moved = true;
      setView({ ...g.v, x: g.v.x + dx, y: g.v.y + dy });
    } else if (g.kind === 'drag') {
      const [x, y] = toWorldPt(e);
      if (Math.hypot(x - g.sx, y - g.sy) > 3) g.moved = true;
      if (!g.moved) return;
      const m = new Map<string, { x: number; y: number }>();
      g.orig.forEach((o, id) =>
        m.set(id, { x: Math.max(0, snap(o.x + x - g.sx)), y: Math.max(0, snap(o.y + y - g.sy)) }),
      );
      setDrag(m);
    } else if (g.kind === 'link') {
      const a = rectsRef.current.get(g.from);
      const [x, y] = toWorldPt(e);
      g.moved = true;
      if (a) setTemp([a.x + a.w, a.y + a.h / 2, x, y]);
    } else if (g.kind === 'marquee') {
      const [x, y] = toWorldPt(e);
      const m = {
        x: Math.min(g.sx, x),
        y: Math.min(g.sy, y),
        w: Math.abs(x - g.sx),
        h: Math.abs(y - g.sy),
      };
      setMarquee(m);
      const inside = graph.nodes
        .filter((n) =>
          hits(m, rectsRef.current.get(n.id) || { x: n.x, y: n.y, w: NODE_W, h: NODE_H }, 0),
        )
        .map((n) => n.id);
      p.onSelect([...new Set([...g.base, ...inside])], 'set');
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    const g = gesture.current;
    gesture.current = null;
    setPanning(false);
    setMarquee(null);
    if (!g) return;
    if (g.kind === 'pan' && !g.moved) {
      p.onSelect([], 'set');
      p.onSelectEdge(null);
      p.onHint(null);
    } else if (g.kind === 'drag') {
      if (g.moved && drag) p.onMove(new Map(drag));
      else if (!e.shiftKey && !e.metaKey) {
        p.onSelect([g.id], 'set');
        p.onOpen(g.id);
      }
      setDrag(null);
    } else if (g.kind === 'link') {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const to = el?.closest<HTMLElement>('.sdn')?.dataset.id;
      if (to && to !== g.from) finishLink(g.from, to);
      else if (!g.moved) {
        setLinkFrom(g.from);
        p.onHint(
          'Теперь нажми на блок, куда ведёт стрелка. Зелёным подсвечены блоки, куда её можно провести. Esc отменяет.',
        );
      } else finishLink(g.from, undefined);
    }
  };

  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const del = t.closest('[data-del]');
    if (del) {
      p.onDelete([del.closest<HTMLElement>('.sdn')!.dataset.id!]);
      return;
    }
    // Кружок, нажатый с клавиатуры (Enter или пробел): стрелка начата, цель выбирается Tab и Enter.
    const port = t.closest('[data-port]');
    if (port && e.detail === 0) {
      setLinkFrom(port.closest<HTMLElement>('.sdn')!.dataset.id!);
      p.onHint(
        'Стрелка начата. Перейди клавишей Tab на блок, куда она ведёт, и нажми Enter. Esc отменяет.',
      );
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    const nodeEl = (e.target as HTMLElement).closest<HTMLElement>('.sdn');
    if (!nodeEl) return;
    e.preventDefault();
    const id = nodeEl.dataset.id!;
    if (!selected.has(id)) p.onSelect([id], 'set');
    p.onContext(id, e.clientX, e.clientY);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (/INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    const nodeEl = t.closest<HTMLElement>('.sdn');
    if (e.key === 'Escape') {
      if (linkFrom || temp) {
        setLinkFrom(null);
        setTemp(null);
        p.onHint(null);
        e.stopPropagation();
      } else if (selEdge != null) {
        p.onSelectEdge(null);
        p.onHint(null);
        e.stopPropagation();
      } else if (selected.size) {
        p.onSelect([], 'set');
        e.stopPropagation();
      }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selEdge != null) p.onDeleteEdge(selEdge);
      else if (selected.size) p.onDelete([...selected]);
      else if (nodeEl) p.onDelete([nodeEl.dataset.id!]);
      return;
    }
    if ((e.key === 'a' || e.key === 'ф') && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      p.onSelect(
        graph.nodes.map((n) => n.id),
        'set',
      );
      return;
    }
    if (!nodeEl || t !== nodeEl) return;
    const id = nodeEl.dataset.id!;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (linkFrom && linkFrom !== id) finishLink(linkFrom, id);
      else {
        p.onSelect([id], 'set');
        p.onOpen(id);
      }
      return;
    }
    const dir = (
      { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<
        string,
        number[]
      >
    )[e.key];
    if (!dir) return;
    e.preventDefault();
    const k = e.shiftKey ? 50 : 10;
    const ids = selected.has(id) ? [...selected] : [id];
    p.onMove(
      new Map(
        ids.map((x) => [
          x,
          {
            x: Math.max(0, byId.get(x)!.x + dir[0] * k),
            y: Math.max(0, byId.get(x)!.y + dir[1] * k),
          },
        ]),
      ),
    );
  };

  // ----- стрелки -----
  const edgeEls = graph.edges.map((e, i) => {
    const a = rects.get(e.from),
      b = rects.get(e.to);
    const na = byId.get(e.from),
      nb = byId.get(e.to);
    if (!na || !nb) return null;
    // Во время перетаскивания прямоугольник едет вместе с блоком.
    const ra = a ? { ...a, x: na.x, y: na.y } : { x: na.x, y: na.y, w: NODE_W, h: NODE_H };
    const rb = b ? { ...b, x: nb.x, y: nb.y } : { x: nb.x, y: nb.y, w: NODE_W, h: NODE_H };
    const { x1, y1, x2, y2, len, nx, ny } = edgeEnds(ra, rb);
    const key = e.from + '>' + e.to;
    const loads = r.edgeLoad[key] || {},
      pass = r.edgePass[key] || {};
    const fl = r.flows.filter((f) => loads[f.id] > 0 && (!show || show === f.id));
    const d = curve(x1, y1, x2, y2),
      sel = selEdge === i;
    const sum = fl.reduce((s, f) => s + loads[f.id], 0),
      got = fl.reduce((s, f) => s + (pass[f.id] ?? loads[f.id]), 0),
      cut = got < sum * 0.995;
    const [mx, my] = curveMid(x1, y1, x2, y2);
    return {
      i,
      mid: [mx, my] as [number, number],
      el: (
        <g key={key} className={`sde${sel ? ' sel' : ''}${fl.length ? ' live' : ''}`} data-e={i}>
          <path className="hit" d={d}>
            <title>{edgeTitle(e)}</title>
          </path>
          <path className="base" d={d} markerEnd={`url(#${sel ? 'sdArrS' : 'sdArr'})`} />
          {fl.map((f, k) => {
            const o = (k - (fl.length - 1) / 2) * 6,
              v = pass[f.id] ?? loads[f.id],
              pid = `sdp-${i}-${f.id}`;
            const n = Math.max(1, Math.min(4, Math.round(1 + Math.log10(v + 1)))),
              dur = +Math.max(0.9, 2.8 - 0.4 * Math.log10(v + 1)).toFixed(1);
            return (
              <g key={f.id}>
                <path
                  id={pid}
                  className="fl"
                  d={curve(x1 + nx * o, y1 + ny * o, x2 + nx * o, y2 + ny * o)}
                  style={{ stroke: f.color }}
                >
                  <title>
                    {f.label}: {fmt(v)} {unit}
                    {v < loads[f.id] * 0.995 ? ` из ${fmt(loads[f.id])}` : ''}
                  </title>
                </path>
                {motion &&
                  Array.from({ length: n }, (_, j) => (
                    <circle key={j} r={3.6} style={{ fill: f.color }}>
                      <animateMotion
                        dur={`${dur}s`}
                        begin={`-${((j * dur) / n).toFixed(2)}s`}
                        repeatCount="indefinite"
                      >
                        <mpath href={`#${pid}`} />
                      </animateMotion>
                    </circle>
                  ))}
              </g>
            );
          })}
          {sum > 0 && len > 90 && (
            <text className={`elab${cut ? ' cut' : ''}`} x={mx} y={my - 8}>
              {fmt(got)}
              {cut ? ` из ${fmt(sum)}` : ''} {unit}
            </text>
          )}
        </g>
      ),
    };
  });
  const selMid = edgeEls.find((x) => x && x.i === selEdge)?.mid;

  const cls = ['sdboard', 'pan', panning && 'panning', (linkFrom || temp) && 'linking']
    .filter(Boolean)
    .join(' ');
  return (
    <Box
      ref={box}
      className={cls}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onKeyDown={onKeyDown}
      data-testid="sd-board"
      sx={{
        ...(boardSx(tokens) as object),
        // Родитель — flex-элемент, его высота для процентов неопределённая: растягиваем доску позиционированием
        position: 'absolute',
        inset: 0,
        backgroundSize: `${20 * view.k}px ${20 * view.k}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <div
        className="world"
        style={
          {
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
            width: world.w,
            height: world.h,
          } as CSSProperties
        }
      >
        <svg className="edges notranslate" width={world.w} height={world.h} aria-hidden>
          <defs>
            <marker
              id="sdArr"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path d="M0 1L9 5L0 9z" fill={c.textSubtle} />
            </marker>
            <marker
              id="sdArrS"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path d="M0 1L9 5L0 9z" fill={c.accent} />
            </marker>
          </defs>
          {edgeEls.map((x) => x?.el)}
          {temp && <path className="temp" d={curve(...temp)} />}
        </svg>
        {nodes.map((g) => {
          const n = r.nodes[g.id];
          if (!n) return null;
          const b = n.def as UiBlock;
          return (
            <BlockNode
              key={g.id}
              g={g}
              n={n}
              r={r}
              unit={unit}
              color={colorOf(b)}
              selected={selected.has(g.id)}
              hot={n === r.m.bottleneck && r.m.maxU > 0.7}
              mark={markMap.get(g.id) || null}
              dragging={!!drag?.has(g.id)}
            />
          );
        })}
        {selMid && selEdge != null && (
          <button
            type="button"
            className="edel"
            aria-label="Удалить стрелку"
            title="Удалить стрелку (Delete)"
            style={{ left: selMid[0] - 13, top: selMid[1] - 13 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => p.onDeleteEdge(selEdge)}
          >
            <Close sx={{ fontSize: 15 }} />
          </button>
        )}
        {marquee && (
          <div
            className="marquee"
            style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
          />
        )}
      </div>
      {graph.nodes.length > 0 && (
        <Minimap
          nodes={nodes}
          rects={rects}
          colorOf={(id) => colorOf(r.nodes[id]?.def as UiBlock)}
          view={view}
          size={size}
          onCenter={(x, y) =>
            setView((v) => ({ ...v, x: size.w / 2 - x * v.k, y: size.h / 2 - y * v.k }))
          }
        />
      )}
    </Box>
  );
};
