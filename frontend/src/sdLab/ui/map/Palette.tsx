/**
 * Палитра блоков: «Основа» (по книге) и «Эксперименты», поиск, сворачиваемые группы. У каждого блока виден
 * эффект, если его добавить (отдельный прогон движка, считается с отставанием, чтобы ползунки не тормозили).
 * Блок перетаскивается на карту или добавляется кликом.
 */
import { useDeferredValue, useMemo, useState } from 'react';
import { Box, InputBase, Stack, Typography } from '@mui/material';
import { ExpandMore, InfoOutlined, Search } from '@mui/icons-material';
import { radius, useTokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/theme-context';
import * as E from '../../engine';
import type { Analysis } from '../../types';
import { T } from '../kit';
import { useLab } from '../useLab';
import type { UiBlock } from '../labTypes';
import { blockColor } from './blockMeta';
import { BlockIcon } from './blockVisual';
import { effects } from './effects';
import type { Effect } from './effects';

export const FitInfo = ({ b }: { b: UiBlock }) =>
  b.fit ? (
    <Box sx={{ fontSize: '0.8rem', lineHeight: 1.5, '& p': { m: 0, mb: 0.5 } }}>
      <p>
        <b style={{ color: 'var(--ok, #16A34A)' }}>Хорош для:</b> {T(b.fit.use)}
      </p>
      <p>
        <b style={{ color: 'var(--bad, #DC2626)' }}>Не стоит:</b> {T(b.fit.avoid)}
      </p>
      <p>
        <b>Ограничения:</b> {T(b.fit.limits)}
      </p>
      <Typography variant="caption" color="text.secondary">
        Числа ориентировочные; в расчёте карты используются учебные коэффициенты.
      </Typography>
    </Box>
  ) : null;

interface Props {
  r: Analysis;
  stage: string;
  onAdd: (type: string) => void;
  onDrop: (type: string, clientX: number, clientY: number) => void;
  onDragging: (on: boolean) => void;
}

export const Palette = ({ r, stage, onAdd, onDrop, onDragging }: Props) => {
  const { L, st, setSt, bk, analyze } = useLab();
  const { c, shadow } = useTokens();
  const { mode } = useTheme();
  const [tab, setTab] = useState<'book' | 'exp'>('book');
  const [q, setQ] = useState('');
  const [info, setInfo] = useState<Set<string>>(new Set());
  const [ghost, setGhost] = useState<{ type: string; x: number; y: number } | null>(null);

  // Эффекты считаем по отложенным значениям: ползунок и перетаскивание остаются плавными.
  const deferredGraph = useDeferredValue(st.graph);
  const deferredR = useDeferredValue(r);
  const extra = tab === 'exp';
  const list = useMemo(
    () =>
      Object.entries(L.blocks).filter(([, b]) => {
        if (!(!!b.extra === extra || (extra && b.alsoExp))) return false;
        const s = q.trim().toLowerCase();
        return (
          !s ||
          [b.name, b.tag, b.group, b.learn?.what].some(
            (x) => x && String(x).toLowerCase().includes(s),
          )
        );
      }),
    [L, extra, q],
  );
  const fx = useMemo(() => {
    const m = new Map<string, Effect[]>();
    list.forEach(([t, b]) => {
      const onMap = deferredGraph.nodes.some((n) => n.type === t);
      if (onMap && !b.multi) return;
      m.set(
        t,
        effects(L, stage, deferredR, analyze(stage, E.addBlock(L, deferredGraph, t, [0, 0]).graph)),
      );
    });
    return m;
    // analyze меняется вместе со сценарием и оценкой — тогда и пересчитываем
  }, [list, deferredGraph, deferredR, L, stage, analyze]);

  const rank = (g: string) => {
    const i = ((extra && L.expGroups) || L.groups || []).indexOf(g);
    return i < 0 ? 99 : i;
  };
  const groups = [...new Set(list.map(([, b]) => b.group || 'Другое'))].sort(
    (a, b) => rank(a) - rank(b),
  );

  const startDrag = (e: React.PointerEvent, t: string) => {
    if (e.button > 0) return;
    const sx = e.clientX,
      sy = e.clientY;
    let dragging = false;
    const mv = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      if (!dragging) {
        dragging = true;
        onDragging(true);
      }
      setGhost({ type: t, x: ev.clientX, y: ev.clientY });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      setGhost(null);
      onDragging(false);
      if (dragging) onDrop(t, ev.clientX, ev.clientY);
      else onAdd(t);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  };

  // Функция, а не компонент: иначе каждая перерисовка пересоздавала бы кнопки и сбрасывала фокус.
  const item = (t: string, b: UiBlock) => {
    const onMap = st.graph.nodes.some((n) => n.type === t);
    const chips = fx.get(t);
    const open = info.has(t);
    const col = blockColor(b, mode);
    return (
      <Box key={t} sx={{ position: 'relative' }}>
        <Box
          component="button"
          type="button"
          onPointerDown={(e: React.PointerEvent) => startDrag(e, t)}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onAdd(t);
            }
          }}
          title="Перетащи на карту или нажми"
          sx={{
            all: 'unset',
            boxSizing: 'border-box',
            width: '100%',
            display: 'flex',
            gap: 1,
            alignItems: 'flex-start',
            p: 1,
            pr: b.fit ? 4 : 1,
            border: `1px solid ${c.border}`,
            borderLeft: `3px solid ${col}`,
            borderRadius: `${radius.md}px`,
            bgcolor: c.surface,
            cursor: 'grab',
            touchAction: 'none',
            transition: 'border-color .12s, box-shadow .12s, transform .12s',
            '&:hover': {
              boxShadow: shadow.sm,
              borderColor: c.borderStrong,
              borderLeftColor: col,
              transform: 'translateY(-1px)',
            },
            '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
            ...(onMap && !b.multi && { opacity: 0.6 }),
          }}
        >
          <Box
            sx={{
              width: 28,
              height: 28,
              flex: '0 0 auto',
              display: 'grid',
              placeItems: 'center',
              borderRadius: '7px',
              bgcolor: `color-mix(in srgb, ${col} 14%, transparent)`,
            }}
          >
            <BlockIcon b={b} size={18} />
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650, fontSize: '0.85rem', lineHeight: 1.25 }} noWrap>
                {b.name}
              </Typography>
              {onMap && (
                <Box
                  component="em"
                  sx={{
                    fontStyle: 'normal',
                    fontSize: '0.68rem',
                    color: c.success,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  на карте
                </Box>
              )}
            </Stack>
            {b.tag && (
              <Typography sx={{ fontSize: '0.74rem', color: c.textSubtle, lineHeight: 1.35 }}>
                {T(b.tag)}
              </Typography>
            )}
            {chips && (
              <Stack direction="row" flexWrap="wrap" useFlexGap spacing={0.5} sx={{ mt: 0.6 }}>
                {chips.length ? (
                  chips.slice(0, 4).map(([text, good]) => (
                    <Box
                      key={text}
                      sx={{
                        fontSize: '0.68rem',
                        px: 0.6,
                        py: 0.1,
                        borderRadius: `${radius.xs}px`,
                        bgcolor: good ? c.successSoft : c.dangerSoft,
                        color: good ? c.success : c.danger,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {text}
                    </Box>
                  ))
                ) : (
                  <Box sx={{ fontSize: '0.68rem', color: c.textSubtle }}>сейчас без эффекта</Box>
                )}
              </Stack>
            )}
          </Box>
        </Box>
        {b.fit && (
          <Box
            component="button"
            type="button"
            aria-expanded={open}
            aria-label={`Когда брать «${b.name}»`}
            title="Для чего подходит, когда не стоит, ограничения"
            onClick={() =>
              setInfo((s) => {
                const n = new Set(s);
                if (n.has(t)) n.delete(t);
                else n.add(t);
                return n;
              })
            }
            sx={{
              all: 'unset',
              cursor: 'pointer',
              position: 'absolute',
              right: 6,
              top: 6,
              width: 24,
              height: 24,
              display: 'grid',
              placeItems: 'center',
              borderRadius: '6px',
              color: open ? c.accent : c.textSubtle,
              '&:hover': { bgcolor: c.surface2, color: c.accent },
              '&:focus-visible': { outline: `2px solid ${c.accent}` },
            }}
          >
            <InfoOutlined sx={{ fontSize: 16 }} />
          </Box>
        )}
        {open && (
          <Box
            sx={{
              mt: 0.5,
              p: 1.25,
              borderRadius: `${radius.md}px`,
              bgcolor: c.surface2,
              border: `1px solid ${c.border}`,
            }}
          >
            <FitInfo b={b} />
          </Box>
        )}
      </Box>
    );
  };

  const nBook = st.graph.nodes.filter((g) => !L.blocks[g.type]?.extra).length,
    nExp = st.graph.nodes.length - nBook;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
      <Box
        role="tablist"
        sx={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 0.5,
          p: 0.5,
          bgcolor: c.surface2,
          borderRadius: `${radius.md}px`,
        }}
      >
        {(
          [
            ['book', bk('По книге', 'Основа'), nBook],
            ['exp', 'Эксперименты', nExp],
          ] as const
        ).map(([id, label, n]) => (
          <Box
            key={id}
            component="button"
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            sx={{
              all: 'unset',
              cursor: 'pointer',
              textAlign: 'center',
              py: 0.75,
              borderRadius: `${radius.sm}px`,
              fontSize: '0.8rem',
              fontWeight: 600,
              color: tab === id ? c.text : c.textMuted,
              bgcolor: tab === id ? c.surface : 'transparent',
              boxShadow: tab === id ? shadow.sm : 'none',
              '&:focus-visible': { outline: `2px solid ${c.accent}` },
            }}
          >
            {id === 'book' ? '📘 ' : '🧪 '}
            {label}
            {n > 0 && (
              <Box component="span" sx={{ ml: 0.5, color: c.textSubtle, fontWeight: 500 }}>
                · {n}
              </Box>
            )}
          </Box>
        ))}
      </Box>
      <Typography sx={{ fontSize: '0.75rem', color: c.textSubtle, my: 1, lineHeight: 1.4 }}>
        {extra
          ? `${bk('В книге их нет', 'В типовой схеме их нет')}. Добавь и посмотри, что станет лучше, а что хуже.`
          : 'Этих блоков хватает для ответа на интервью.'}
      </Typography>
      <Stack
        direction="row"
        alignItems="center"
        spacing={0.75}
        sx={{
          px: 1,
          py: 0.5,
          mb: 1,
          border: `1px solid ${c.border}`,
          borderRadius: `${radius.md}px`,
          bgcolor: c.surface,
        }}
      >
        <Search sx={{ fontSize: 17, color: c.textSubtle }} />
        <InputBase
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Найти блок: Kafka, кэш…"
          inputProps={{ 'aria-label': 'Найти блок' }}
          sx={{ fontSize: '0.82rem', flex: 1 }}
        />
      </Stack>
      <Box sx={{ overflowY: 'auto', minHeight: 0, flex: 1, pr: 0.5, mr: -0.5 }}>
        {groups.map((g) => {
          const key = (extra ? 'x:' : 'b:') + g,
            closed = !!st.palClosed[key] && !q;
          const items = list.filter(([, b]) => (b.group || 'Другое') === g);
          return (
            <Box key={key} sx={{ mb: 1 }}>
              <Box
                component="button"
                type="button"
                aria-expanded={!closed}
                onClick={() =>
                  setSt((s) => ({ ...s, palClosed: { ...s.palClosed, [key]: !closed } }))
                }
                sx={{
                  all: 'unset',
                  cursor: 'pointer',
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  py: 0.5,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  color: c.textSubtle,
                  '&:hover': { color: c.text },
                }}
              >
                <ExpandMore
                  sx={{
                    fontSize: 16,
                    transform: closed ? 'rotate(-90deg)' : 'none',
                    transition: 'transform .15s',
                  }}
                />
                <Box sx={{ flex: 1 }}>{g}</Box>
                <Box sx={{ fontWeight: 500 }}>{items.length}</Box>
              </Box>
              {!closed && <Stack spacing={0.75}>{items.map(([t, b]) => item(t, b))}</Stack>}
            </Box>
          );
        })}
        {!groups.length && (
          <Typography sx={{ fontSize: '0.8rem', color: c.textSubtle, py: 2, textAlign: 'center' }}>
            Ничего не нашлось
          </Typography>
        )}
      </Box>
      {ghost && (
        <Box
          sx={{
            position: 'fixed',
            left: ghost.x,
            top: ghost.y,
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            zIndex: 2000,
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            px: 1.25,
            py: 0.75,
            bgcolor: c.surface,
            border: `1px solid ${c.accent}`,
            borderRadius: `${radius.md}px`,
            boxShadow: shadow.lg,
            fontSize: '0.82rem',
            fontWeight: 600,
          }}
        >
          <BlockIcon b={L.blocks[ghost.type]} size={16} />
          {L.blocks[ghost.type].name}
        </Box>
      )}
    </Box>
  );
};
