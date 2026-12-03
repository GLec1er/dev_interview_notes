import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import { Add, CenterFocusStrong, Remove } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { edgeKey, kindColors, type DiagramEdge, type DiagramNode, type Side } from './types';

const DEFAULT_W = 230;
const DEFAULT_H = 88;
/** 1 = один пиксель на единицу viewBox: текст рисуется в заявленном размере (16/12.5 px), а не ужимается. */
const ZOOM_STEPS = [0.5, 0.6, 0.75, 0.9, 1, 1.25, 1.5, 2];

const box = (n: DiagramNode) => ({ x: n.x, y: n.y, w: n.w ?? DEFAULT_W, h: n.h ?? DEFAULT_H });

const anchor = (n: DiagramNode, side: Side) => {
  const b = box(n);
  switch (side) {
    case 'top':
      return { x: b.x + b.w / 2, y: b.y };
    case 'bottom':
      return { x: b.x + b.w / 2, y: b.y + b.h };
    case 'left':
      return { x: b.x, y: b.y + b.h / 2 };
    default:
      return { x: b.x + b.w, y: b.y + b.h / 2 };
  }
};

const autoSides = (a: DiagramNode, b: DiagramNode): [Side, Side] => {
  const ba = box(a);
  const bb = box(b);
  const dx = bb.x + bb.w / 2 - (ba.x + ba.w / 2);
  const dy = bb.y + bb.h / 2 - (ba.y + ba.h / 2);
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? ['right', 'left'] : ['left', 'right'];
  return dy > 0 ? ['bottom', 'top'] : ['top', 'bottom'];
};

const edgePath = (from: DiagramNode, to: DiagramNode, e: DiagramEdge) => {
  const [sa, sb] = autoSides(from, to);
  const fs = e.fromSide ?? sa;
  const ts = e.toSide ?? sb;
  const p1 = anchor(from, fs);
  const p2 = anchor(to, ts);
  if (e.via && e.via.length > 0) {
    const pts = [p1, ...e.via, p2];
    const a = e.via[0];
    const b = e.via[1] ?? p2;
    return {
      d: pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }
  const vertical = (s: Side) => s === 'top' || s === 'bottom';
  let d: string;
  if (vertical(fs) && !vertical(ts)) {
    d = `M ${p1.x} ${p1.y} L ${p1.x} ${p2.y} L ${p2.x} ${p2.y}`;
  } else if (!vertical(fs) && vertical(ts)) {
    d = `M ${p1.x} ${p1.y} L ${p2.x} ${p1.y} L ${p2.x} ${p2.y}`;
  } else if (vertical(fs)) {
    const my = (p1.y + p2.y) / 2;
    d = `M ${p1.x} ${p1.y} L ${p1.x} ${my} L ${p2.x} ${my} L ${p2.x} ${p2.y}`;
  } else {
    const mx = (p1.x + p2.x) / 2;
    d = `M ${p1.x} ${p1.y} L ${mx} ${p1.y} L ${mx} ${p2.y} L ${p2.x} ${p2.y}`;
  }
  return { d, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } };
};

/** Примерная ширина моноширинной подписи в единицах viewBox. */
const labelWidth = (s: string, size: number) => s.length * size * 0.62 + 14;

export interface DiagramProps {
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  width: number;
  height: number;
  /** id блока или `e:from>to` для связи. */
  selected: string | null;
  onSelect: (id: string) => void;
  /** Пунктирная рамка вокруг группы узлов (docker-сеть и т.п.). */
  group?: { label: string; ids: string[] };
  /** Проигрывание пути запроса: текущий блок и связь, по которой он пришёл. */
  flow?: { node: string; via?: string; visited: Set<string> } | null;
  /** Высота области просмотра (в полноэкранном режиме — весь экран). */
  maxHeight?: string;
  /** Содержимое рядом с кнопками зума (например, текущий шаг пути запроса). */
  toolbarLeft?: React.ReactNode;
  /** Ширина панели, перекрывающей окно справа: выделенный блок прокручиваем в оставшуюся видимую часть. */
  rightInset?: number;
}

export const Diagram: React.FC<DiagramProps> = ({
  nodes,
  edges,
  width,
  height,
  selected,
  onSelect,
  group,
  flow,
  maxHeight = '78vh',
  toolbarLeft,
  rightInset = 0,
}) => {
  const { c } = useTokens();
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(
    null,
  );

  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);

  const selectedEdge = selected?.startsWith('e:') ? selected.slice(2) : null;
  const focusNode = hovered ?? (selectedEdge ? null : selected);

  /** Блоки, связанные с выделенным (или наведённым) блоком/связью — остальные приглушаются. */
  const related = useMemo(() => {
    if (flow) return null;
    if (selectedEdge && !hovered) {
      const e = edges.find((x) => edgeKey(x) === selectedEdge);
      return e ? new Set([e.from, e.to]) : null;
    }
    if (!focusNode) return null;
    const s = new Set<string>([focusNode]);
    edges.forEach((e) => {
      if (e.from === focusNode) s.add(e.to);
      if (e.to === focusNode) s.add(e.from);
    });
    return s;
  }, [focusNode, selectedEdge, hovered, edges, flow]);

  const groupBox = useMemo(() => {
    if (!group) return null;
    const bs = group.ids.map((id) => box(byId[id]));
    const pad = 22;
    const x = Math.min(...bs.map((b) => b.x)) - pad;
    const y = Math.min(...bs.map((b) => b.y)) - pad - 16;
    const x2 = Math.max(...bs.map((b) => b.x + b.w)) + pad;
    const y2 = Math.max(...bs.map((b) => b.y + b.h)) + pad;
    return { x, y, w: x2 - x, h: y2 - y };
  }, [group, byId]);

  const zoomTo = (z: number) => {
    const el = scroller.current;
    if (!el) return setZoom(z);
    // Держим центр видимой области на месте.
    const cx = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
    const cy = (el.scrollTop + el.clientHeight / 2) / el.scrollHeight;
    setZoom(z);
    requestAnimationFrame(() => {
      el.scrollLeft = cx * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = cy * el.scrollHeight - el.clientHeight / 2;
    });
  };
  const prevZoom = [...ZOOM_STEPS].reverse().find((z) => z < zoom - 0.001);
  const nextZoom = ZOOM_STEPS.find((z) => z > zoom + 0.001);
  const fit = () => {
    const el = scroller.current;
    if (el) zoomTo(Math.min(1, el.clientWidth / width));
  };

  /** Выделенный блок (или шаг пути запроса) прокручиваем в видимую часть области схемы. */
  const target = flow?.node ?? (selected && !selected.startsWith('e:') ? selected : null);
  useEffect(() => {
    const el = scroller.current;
    const n = target ? byId[target] : undefined;
    if (!el || !n) return;
    const b = box(n);
    const [x1, y1, x2, y2] = [b.x * zoom, b.y * zoom, (b.x + b.w) * zoom, (b.y + b.h) * zoom];
    // Правая часть области может быть под панелью деталей; если она закрыта почти целиком (мобильный), не учитываем.
    const covered = rightInset
      ? Math.max(0, el.getBoundingClientRect().right - (window.innerWidth - rightInset))
      : 0;
    const viewW = covered < el.clientWidth * 0.75 ? el.clientWidth - covered : el.clientWidth;
    const visible =
      x1 >= el.scrollLeft &&
      x2 <= el.scrollLeft + viewW &&
      y1 >= el.scrollTop &&
      y2 <= el.scrollTop + el.clientHeight;
    if (visible) return;
    el.scrollTo({
      left: (x1 + x2) / 2 - viewW / 2,
      top: (y1 + y2) / 2 - el.clientHeight / 2,
      behavior: 'smooth',
    });
  }, [target, byId, zoom, rightInset]);

  const onPointerDown = (ev: React.PointerEvent) => {
    const el = scroller.current;
    if (!el || ev.button !== 0) return;
    drag.current = {
      x: ev.clientX,
      y: ev.clientY,
      left: el.scrollLeft,
      top: el.scrollTop,
      moved: false,
    };
  };
  const onPointerMove = (ev: React.PointerEvent) => {
    const el = scroller.current;
    const d = drag.current;
    if (!el || !d) return;
    const dx = ev.clientX - d.x;
    const dy = ev.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    el.scrollLeft = d.left - dx;
    el.scrollTop = d.top - dy;
  };
  const endDrag = () => {
    // Сбрасываем после click, чтобы перетаскивание не засчиталось кликом по блоку.
    setTimeout(() => {
      drag.current = null;
    }, 0);
  };
  const click = (id: string) => {
    if (drag.current?.moved) return;
    onSelect(id);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 2, mb: 1, minHeight: 40 }}>
        <Box
          sx={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 0.25,
            p: 0.25,
            border: `1px solid ${c.border}`,
            borderRadius: `${radius.md}px`,
            backgroundColor: c.surface,
            boxShadow: '0 2px 8px rgba(0,0,0,.08)',
          }}
        >
          <Tooltip title="Уменьшить">
            <span>
              <IconButton
                size="small"
                aria-label="Уменьшить"
                disabled={prevZoom === undefined}
                onClick={() => prevZoom !== undefined && zoomTo(prevZoom)}
              >
                <Remove fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Реальный размер (100%)">
            <Box
              component="button"
              type="button"
              onClick={() => zoomTo(1)}
              aria-label={`Масштаб ${Math.round(zoom * 100)}%, сбросить до 100%`}
              sx={{
                all: 'unset',
                cursor: 'pointer',
                fontFamily: fonts.mono,
                fontSize: 12,
                minWidth: 44,
                textAlign: 'center',
                color: c.textMuted,
                borderRadius: `${radius.xs}px`,
                '&:hover': { color: c.text },
                '&:focus-visible': { outline: `2px solid ${c.accent}` },
              }}
            >
              {Math.round(zoom * 100)}%
            </Box>
          </Tooltip>
          <Tooltip title="Увеличить">
            <span>
              <IconButton
                size="small"
                aria-label="Увеличить"
                disabled={nextZoom === undefined}
                onClick={() => nextZoom !== undefined && zoomTo(nextZoom)}
              >
                <Add fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
          <Tooltip title="Вписать по ширине">
            <IconButton size="small" aria-label="Вписать по ширине" onClick={fit}>
              <CenterFocusStrong fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>{toolbarLeft}</Box>
      </Box>

      <Box
        ref={scroller}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
        sx={{
          overflow: 'auto',
          maxHeight,
          WebkitOverflowScrolling: 'touch',
          cursor: 'grab',
          '&:active': { cursor: 'grabbing' },
          userSelect: 'none',
        }}
      >
        {/* Пока справа открыта панель деталей, даём схеме прокрутиться дальше вправо, чтобы крайние блоки можно было вывести из-под панели. */}
        <Box sx={{ width: width * zoom + rightInset }}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            width={width * zoom}
            height={height * zoom}
            style={{ display: 'block', fontFamily: fonts.sans }}
            role="group"
            aria-label="Схема системы"
          >
            <defs>
              <marker
                id="arch-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill={c.textSubtle} />
              </marker>
              <marker
                id="arch-arrow-hl"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill={c.accent} />
              </marker>
              <pattern id="arch-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke={c.gridLine} strokeWidth="1" />
              </pattern>
              <style>{`
              @keyframes arch-flow { to { stroke-dashoffset: -24; } }
              .arch-flowing { stroke-dasharray: 8 4; animation: arch-flow .6s linear infinite; }
              @keyframes arch-pulse { 0%,100% { opacity: .9 } 50% { opacity: .25 } }
              .arch-pulse { animation: arch-pulse 1.4s ease-in-out infinite; }
              @media (prefers-reduced-motion: reduce) { .arch-flowing, .arch-pulse { animation: none; } }
              .arch-edge, .arch-node { outline: none; }
              .arch-edge:focus-visible .arch-line { stroke: ${c.accent}; stroke-width: 4px; }
              .arch-node:focus-visible .arch-frame { stroke: ${c.accent}; stroke-width: 3px; }
            `}</style>
            </defs>

            <rect x="0" y="0" width={width} height={height} fill="url(#arch-grid)" />

            {group && groupBox && (
              <g>
                <rect
                  x={groupBox.x}
                  y={groupBox.y}
                  width={groupBox.w}
                  height={groupBox.h}
                  rx={16}
                  fill={c.surface2}
                  fillOpacity={0.35}
                  stroke={c.borderStrong}
                  strokeDasharray="6 6"
                />
                <text
                  x={groupBox.x + 16}
                  y={groupBox.y + 22}
                  fontSize="13"
                  fill={c.textMuted}
                  fontFamily={fonts.mono}
                >
                  {group.label}
                </text>
              </g>
            )}

            {edges.map((e) => {
              const from = byId[e.from];
              const to = byId[e.to];
              if (!from || !to) return null;
              const key = edgeKey(e);
              const { d, mid } = edgePath(from, to, e);
              const isSel = selectedEdge === key;
              const inFlow = flow?.via === key;
              const touches = !!focusNode && (e.from === focusNode || e.to === focusNode);
              const hl = isSel || inFlow || touches;
              const dim = flow ? !inFlow : (!!focusNode || !!selectedEdge) && !hl;
              const label = e.label;
              const lw = label ? labelWidth(label, 12) : 0;
              return (
                <g
                  key={key}
                  opacity={dim ? 0.22 : 1}
                  className="arch-edge"
                  style={{ transition: 'opacity .2s', cursor: e.facts ? 'pointer' : 'default' }}
                  onClick={e.facts ? () => click(`e:${key}`) : undefined}
                  onKeyDown={
                    e.facts
                      ? (ev) => {
                          if (ev.key === 'Enter' || ev.key === ' ') {
                            ev.preventDefault();
                            onSelect(`e:${key}`);
                          }
                        }
                      : undefined
                  }
                  tabIndex={e.facts ? 0 : undefined}
                  role={e.facts ? 'button' : undefined}
                  aria-label={e.facts ? `Связь ${from.title} → ${to.title}` : undefined}
                  aria-pressed={e.facts ? isSel : undefined}
                >
                  {/* Широкая прозрачная дорожка — чтобы в связь было легко попасть мышью. */}
                  <path d={d} fill="none" stroke="transparent" strokeWidth={16} />
                  <path
                    d={d}
                    fill="none"
                    stroke={hl ? c.accent : c.borderStrong}
                    strokeWidth={hl ? 2.5 : 1.75}
                    strokeDasharray={e.dashed && !inFlow ? '6 6' : undefined}
                    className={inFlow ? 'arch-line arch-flowing' : 'arch-line'}
                    markerEnd={`url(#${hl ? 'arch-arrow-hl' : 'arch-arrow'})`}
                  />
                  {label && (
                    <g>
                      <rect
                        x={mid.x - lw / 2}
                        y={mid.y - 12}
                        width={lw}
                        height={24}
                        rx={7}
                        fill={isSel ? c.accentSoft : c.bg}
                        stroke={hl ? c.accentBorder : c.border}
                      />
                      <text
                        x={mid.x}
                        y={mid.y + 4.5}
                        textAnchor="middle"
                        fontSize="12"
                        fontFamily={fonts.mono}
                        fill={hl ? c.accent : c.textMuted}
                      >
                        {label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {nodes.map((n) => {
              const b = box(n);
              const col = kindColors(c, n.kind);
              const isSel = selected === n.id;
              const isFlow = flow?.node === n.id;
              const visited = !!flow?.visited.has(n.id);
              const dim = flow ? !visited && !isFlow : !!related && !related.has(n.id);
              const active = isSel || isFlow || hovered === n.id;
              return (
                <g
                  key={n.id}
                  onClick={() => click(n.id)}
                  onMouseEnter={() => setHovered(n.id)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(n.id)}
                  onBlur={() => setHovered(null)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' || ev.key === ' ') {
                      ev.preventDefault();
                      onSelect(n.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${n.title}: ${n.subtitle}`}
                  aria-pressed={isSel}
                  className="arch-node"
                  style={{ cursor: 'pointer', transition: 'opacity .2s' }}
                  opacity={dim ? 0.3 : 1}
                >
                  {isFlow && (
                    <rect
                      className="arch-pulse"
                      x={b.x - 7}
                      y={b.y - 7}
                      width={b.w + 14}
                      height={b.h + 14}
                      rx={18}
                      fill="none"
                      stroke={c.accent}
                      strokeWidth={3}
                    />
                  )}
                  <rect
                    className="arch-frame"
                    x={b.x}
                    y={b.y}
                    width={b.w}
                    height={b.h}
                    rx={14}
                    fill={c.surface}
                    stroke={active ? col.fg : c.border}
                    strokeWidth={active ? 2.5 : 1}
                  />
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={14} fill={col.bg} />
                  <rect x={b.x} y={b.y + 14} width={4} height={b.h - 28} rx={2} fill={col.fg} />
                  <text x={b.x + 18} y={b.y + 30} fontSize="16" fontWeight={650} fill={c.text}>
                    {n.title}
                  </text>
                  <text
                    x={b.x + 18}
                    y={b.y + 53}
                    fontSize="12.5"
                    fill={c.textMuted}
                    fontFamily={fonts.mono}
                  >
                    {n.subtitle}
                  </text>
                  {n.badge && (
                    <g>
                      <rect
                        x={b.x + 18}
                        y={b.y + b.h - 26}
                        width={labelWidth(n.badge, 11) - 4}
                        height={18}
                        rx={9}
                        fill={c.surface}
                        stroke={col.fg}
                        strokeOpacity={0.45}
                      />
                      <text
                        x={b.x + 23}
                        y={b.y + b.h - 13.5}
                        fontSize="11"
                        fontFamily={fonts.mono}
                        fill={col.text}
                      >
                        {n.badge}
                      </text>
                    </g>
                  )}
                  <text
                    x={b.x + b.w - 16}
                    y={b.y + b.h - 13}
                    fontSize="16"
                    textAnchor="end"
                    fill={active ? col.fg : c.textSubtle}
                    aria-hidden
                  >
                    {isSel ? '●' : '›'}
                  </text>
                </g>
              );
            })}
          </svg>
        </Box>
      </Box>
    </Box>
  );
};
