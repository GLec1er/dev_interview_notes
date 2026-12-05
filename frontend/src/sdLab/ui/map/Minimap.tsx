/**
 * Миникарта в углу доски: вся схема и рамка видимой части; клик или перетаскивание переносит вид.
 * Показывается, только когда схема не помещается в кадр.
 */
import { useRef } from 'react';
import { Box } from '@mui/material';
import { radius, useTokens } from '../../../theme/tokens';
import type { GraphNode } from '../../types';
import { NODE_H, NODE_W } from './geometry';
import type { Rects } from './geometry';
import type { View } from './Board';

const MW = 168,
  MH = 104,
  PAD = 30;

export const Minimap = ({
  nodes,
  rects,
  colorOf,
  view,
  size,
  onCenter,
}: {
  nodes: GraphNode[];
  rects: Rects;
  colorOf: (id: string) => string;
  view: View;
  size: { w: number; h: number };
  onCenter: (x: number, y: number) => void;
}) => {
  const { c, shadow } = useTokens();
  const svg = useRef<SVGSVGElement>(null);
  const list = nodes.map((n) => ({
    id: n.id,
    ...(rects.get(n.id) || { x: n.x, y: n.y, w: NODE_W, h: NODE_H }),
    x: n.x,
    y: n.y,
  }));
  // Охват: схема плюс видимая часть, чтобы рамка не уезжала за край миникарты.
  const vx = -view.x / view.k,
    vy = -view.y / view.k,
    vw = size.w / view.k,
    vh = size.h / view.k;
  // Схема целиком в кадре: миникарта ничего не добавляет и только закрывала бы угол доски.
  if (list.every((q) => q.x >= vx && q.y >= vy && q.x + q.w <= vx + vw && q.y + q.h <= vy + vh))
    return null;
  const x0 = Math.min(vx, ...list.map((q) => q.x)) - PAD,
    y0 = Math.min(vy, ...list.map((q) => q.y)) - PAD;
  const x1 = Math.max(vx + vw, ...list.map((q) => q.x + q.w)) + PAD,
    y1 = Math.max(vy + vh, ...list.map((q) => q.y + q.h)) + PAD;
  const s = Math.min(MW / (x1 - x0), MH / (y1 - y0));

  const move = (e: React.PointerEvent) => {
    const b = svg.current!.getBoundingClientRect();
    onCenter(x0 + (e.clientX - b.left) / s, y0 + (e.clientY - b.top) / s);
  };
  return (
    <Box
      sx={{
        position: 'absolute',
        right: 10,
        bottom: 10,
        width: MW,
        height: MH,
        bgcolor: c.surface,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.md}px`,
        boxShadow: shadow.md,
        overflow: 'hidden',
        opacity: 0.92,
        display: { xs: 'none', sm: 'block' },
        zIndex: 6,
        cursor: 'pointer',
        '&:hover': { opacity: 1 },
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.buttons && move(e)}
    >
      <svg
        ref={svg}
        width={MW}
        height={MH}
        aria-label="Миникарта: нажми, чтобы перейти к месту схемы"
        role="img"
      >
        {list.map((q) => (
          <rect
            key={q.id}
            x={(q.x - x0) * s}
            y={(q.y - y0) * s}
            width={q.w * s}
            height={q.h * s}
            rx={2}
            fill={colorOf(q.id)}
            opacity={0.75}
          />
        ))}
        <rect
          x={(vx - x0) * s}
          y={(vy - y0) * s}
          width={vw * s}
          height={vh * s}
          fill={c.accentSoft}
          stroke={c.accent}
          strokeWidth={1.2}
          rx={3}
        />
      </svg>
    </Box>
  );
};
