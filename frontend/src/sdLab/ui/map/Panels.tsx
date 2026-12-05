/**
 * Панели вокруг карты: плитки метрик, «что сломалось», проверка схемы (цели, потоки, подсказки),
 * сравнение с эталоном и сценарий нагрузки. Во время пробного интервью подсказки, эталон и проверка скрыты.
 */
import { useState } from 'react';
import { Box, LinearProgress, Slider, Stack, Tooltip, Typography } from '@mui/material';
import {
  ArrowDropDown,
  ArrowDropUp,
  CheckCircle,
  ErrorOutline,
  RadioButtonUnchecked,
  WarningAmber,
  LightbulbOutlined,
} from '@mui/icons-material';
import { radius, useTokens } from '../../../theme/tokens';
import type { Analysis } from '../../types';
import { dec1, fmt, money, ms, pct } from '../format';
import { FlowDot, GroupTitle, Reveal, T } from '../kit';
import { useLab } from '../useLab';
import type { Adapted } from '../useLab';

type Tone = 'ok' | 'warn' | 'bad' | 'acc';
interface Tile {
  k: string;
  label: string;
  v: number | null;
  show: string;
  sub: string;
  tone?: Tone;
  better: 1 | -1;
}

export const Kpis = ({ r, stage }: { r: Analysis; stage: string }) => {
  const { L } = useLab();
  const { c } = useTokens();
  const m = r.m,
    deep = stage === 'deep',
    CX = L.cx || [14, 20];
  const lat = (id: string) => {
    const f = r.flows.find((x) => x.id === id);
    return f && f.ok ? f.lat : null;
  };
  const tiles: Tile[] = [
    {
      k: 'served',
      label: 'Выдерживаем',
      v: m.served,
      show: m.routed ? Math.round(m.served * 100) + '%' : '—',
      tone: !m.routed ? 'bad' : m.served >= 1 ? (m.maxU > 0.9 ? 'warn' : 'ok') : 'bad',
      sub: !m.routed
        ? 'схема не достроена'
        : m.bottleneck
          ? 'узкое место: ' + m.bottleneck.def.name
          : 'нет нагрузки',
      better: 1,
    },
    ...(m.bgU
      ? [
          {
            k: 'bg',
            label: 'Фоновая очередь',
            v: m.bgU,
            show: pct(m.bgU),
            tone: (m.bgU > 1 ? 'warn' : 'ok') as Tone,
            sub: m.bgU > 1 ? 'не успевает, очередь растёт' : 'успевает',
            better: -1 as const,
          },
        ]
      : []),
    ...L.kpiFlows.map((f) => {
      const v = lat(f.id);
      return {
        k: f.id,
        label: f.label,
        v,
        show: v == null ? '—' : ms(v),
        sub: 'задержка p50',
        better: -1 as const,
      };
    }),
    ...(deep
      ? L.metrics.map((x) => {
          const v = Number(m[x.id]) || 0;
          return m.routed
            ? {
                k: x.id,
                label: x.label,
                v,
                show: fmt(v),
                tone: (v > 0 ? (x.bad ? 'bad' : 'warn') : 'ok') as Tone,
                sub: x.sub || 'за день сценария',
                better: -1 as const,
              }
            : {
                k: x.id,
                label: x.label,
                v: null,
                show: '—',
                sub: 'схема не достроена',
                better: -1 as const,
              };
        })
      : []),
    {
      k: 'cost',
      label: 'Стоимость',
      v: m.cost,
      show: money(m.cost),
      sub: 'в месяц, условно',
      better: -1,
    },
    {
      k: 'cx',
      label: 'Сложность',
      v: m.cx,
      show: dec1(m.cx),
      tone: m.cx > CX[1] ? 'bad' : m.cx > CX[0] ? 'warn' : undefined,
      sub: 'условных баллов',
      better: -1,
    },
  ];
  // Прошлые значения плиток для стрелок «стало лучше/хуже»: обновляем, только когда числа изменились.
  const vals = Object.fromEntries(tiles.map((t) => [t.k, t.v]));
  const key = JSON.stringify(vals);
  const [seen, setSeen] = useState<{
    key: string;
    cur: Record<string, number | null>;
    old: Record<string, number | null> | null;
  }>({ key, cur: vals, old: null });
  if (seen.key !== key) setSeen({ key, cur: vals, old: seen.cur });
  const old = seen.key === key ? seen.old : seen.cur;
  const toneColor = (t?: Tone) =>
    t === 'ok' ? c.success : t === 'warn' ? c.warning : t === 'bad' ? c.danger : c.accent;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
        gap: 1,
        mb: 1.5,
      }}
      role="list"
      aria-label="Метрики схемы"
    >
      {tiles.map((t) => {
        const p = old?.[t.k];
        const dv = p != null && t.v != null ? t.v - p : 0,
          rel = p ? Math.abs(dv / p) : Math.abs(dv);
        const good = dv * t.better > 0;
        return (
          <Box
            role="listitem"
            key={t.k}
            sx={{
              position: 'relative',
              p: 1.25,
              pl: 1.5,
              bgcolor: c.surface,
              border: `1px solid ${c.border}`,
              borderRadius: `${radius.md}px`,
              overflow: 'hidden',
              '&::before': {
                content: '""',
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: 3,
                bgcolor: toneColor(t.tone),
              },
            }}
          >
            <Typography sx={{ fontSize: '0.72rem', color: c.textSubtle, fontWeight: 600 }} noWrap>
              {t.label}
            </Typography>
            <Stack direction="row" alignItems="center" spacing={0.25}>
              <Typography
                sx={{
                  fontSize: '1.2rem',
                  fontWeight: 750,
                  fontVariantNumeric: 'tabular-nums',
                  letterSpacing: '-0.01em',
                }}
              >
                {t.show}
              </Typography>
              {rel > 0.01 &&
                (dv > 0 ? (
                  <ArrowDropUp
                    key={String(t.v)}
                    sx={{ color: good ? c.success : c.danger, animation: 'sdBlink 1.2s ease-out' }}
                  />
                ) : (
                  <ArrowDropDown
                    key={String(t.v)}
                    sx={{ color: good ? c.success : c.danger, animation: 'sdBlink 1.2s ease-out' }}
                  />
                ))}
            </Stack>
            <Typography sx={{ fontSize: '0.7rem', color: c.textMuted }} noWrap title={t.sub}>
              {T(t.sub)}
            </Typography>
          </Box>
        );
      })}
      <style>{'@keyframes sdBlink{0%{transform:scale(1.6)}100%{transform:scale(1)}}'}</style>
    </Box>
  );
};

export const Broken = ({ r }: { r: Analysis }) => {
  const { c } = useTokens();
  const { st } = useLab();
  const bad = r.warnings.filter((w) => w.lvl === 'bad');
  if (!bad.length || st.interview) return null;
  return (
    <Box
      role="alert"
      sx={{
        mb: 1.5,
        p: 1.5,
        borderRadius: `${radius.md}px`,
        bgcolor: c.dangerSoft,
        border: `1px solid color-mix(in srgb, ${c.danger} 35%, transparent)`,
      }}
    >
      <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mb: 0.5 }}>
        <ErrorOutline sx={{ fontSize: 18, color: c.danger }} />
        <Typography sx={{ fontWeight: 700, fontSize: '0.88rem' }}>Что сломалось</Typography>
      </Stack>
      <Box component="ul" sx={{ m: 0, pl: 3.25, fontSize: '0.85rem', lineHeight: 1.55 }}>
        {bad.map((w) => (
          <li key={w.text}>{T(w.text)}</li>
        ))}
      </Box>
    </Box>
  );
};

/** Проверка схемы: цели шага, легенда потоков (клик оставляет на карте один поток), подсказки движка. */
export const Checks = ({ r, stage }: { r: Analysis; stage: string }) => {
  const { L, st, setSt } = useLab();
  const { c } = useTokens();
  const unit = L.unit || 'rps';
  const iv = !!st.interview;
  const goals = L.goals[stage] || [],
    ok = goals.map((g) => !!st.graph.nodes.length && !!g.check(r)),
    done = ok.filter(Boolean).length;
  const order = { bad: 0, warn: 1, info: 2 } as const;
  const rest = r.warnings
    .filter((w) => w.lvl !== 'bad')
    .sort((a, b) => order[a.lvl] - order[b.lvl]);
  return (
    <Box>
      {!iv && (
        <>
          <GroupTitle first>Проверка схемы</GroupTitle>
          <LinearProgress
            variant="determinate"
            value={goals.length ? (done / goals.length) * 100 : 0}
            sx={{
              height: 6,
              borderRadius: 9,
              bgcolor: c.surface2,
              '& .MuiLinearProgress-bar': {
                bgcolor: done === goals.length ? c.success : c.accent,
                borderRadius: 9,
              },
            }}
          />
          <Typography sx={{ fontSize: '0.78rem', color: c.textMuted, mt: 0.5, mb: 1 }}>
            Выполнено {done} из {goals.length}
            {done === goals.length && goals.length ? ' 🎉' : ''}
          </Typography>
          <Stack component="ul" spacing={0.6} sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {goals.map((g, i) => (
              <Stack
                component="li"
                key={g.text}
                direction="row"
                spacing={0.75}
                alignItems="flex-start"
                sx={{ fontSize: '0.82rem', lineHeight: 1.4, color: ok[i] ? c.text : c.textMuted }}
              >
                {ok[i] ? (
                  <CheckCircle sx={{ fontSize: 16, color: c.success, mt: '1px' }} />
                ) : (
                  <RadioButtonUnchecked sx={{ fontSize: 16, color: c.textSubtle, mt: '1px' }} />
                )}
                <span>{T(g.text)}</span>
              </Stack>
            ))}
          </Stack>
        </>
      )}
      <GroupTitle first={iv}>Потоки</GroupTitle>
      <Typography sx={{ fontSize: '0.74rem', color: c.textSubtle, mb: 0.75 }}>
        Нажми на поток, чтобы оставить на карте только его.
      </Typography>
      <Stack spacing={0.5}>
        {r.flows
          .filter((f) => !f.optional || f.ok)
          .map((f) => {
            const on = st.show === f.id;
            return (
              <Box
                key={f.id}
                component="button"
                type="button"
                aria-pressed={on}
                onClick={() => setSt((s) => ({ ...s, show: s.show === f.id ? null : f.id }))}
                sx={{
                  all: 'unset',
                  cursor: 'pointer',
                  display: 'grid',
                  gridTemplateColumns: 'auto 1fr',
                  columnGap: 0.75,
                  alignItems: 'center',
                  px: 1,
                  py: 0.6,
                  borderRadius: `${radius.sm}px`,
                  border: `1px solid ${on ? c.accent : 'transparent'}`,
                  bgcolor: on ? c.accentSoft : 'transparent',
                  opacity: f.ok ? 1 : 0.65,
                  '&:hover': { bgcolor: on ? c.accentSoft : c.surface2 },
                  '&:focus-visible': { outline: `2px solid ${c.accent}` },
                }}
              >
                <FlowDot color={f.color} />
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 600 }} noWrap>
                  {f.label}
                </Typography>
                <span />
                <Typography sx={{ fontSize: '0.72rem', color: c.textMuted }}>
                  {fmt(f.rate)} {unit} · {f.ok ? ms(f.lat) : 'не доходит'}
                  {f.ok && (f.pass ?? 1) < 0.995 && (
                    <Box component="b" sx={{ color: c.danger }}>
                      {' '}
                      · проходит {pct(f.pass!)}
                    </Box>
                  )}
                </Typography>
              </Box>
            );
          })}
      </Stack>
      {!iv && (
        <>
          <GroupTitle>Подсказки</GroupTitle>
          <Stack spacing={0.75}>
            {rest.length ? (
              rest.map((w) => (
                <Stack
                  key={w.text}
                  direction="row"
                  spacing={0.75}
                  sx={{
                    fontSize: '0.8rem',
                    lineHeight: 1.45,
                    p: 1,
                    borderRadius: `${radius.sm}px`,
                    bgcolor: w.lvl === 'warn' ? c.warningSoft : c.infoSoft,
                  }}
                >
                  {w.lvl === 'warn' ? (
                    <WarningAmber sx={{ fontSize: 16, color: c.warning }} />
                  ) : (
                    <LightbulbOutlined sx={{ fontSize: 16, color: c.info }} />
                  )}
                  <span>{T(w.text)}</span>
                </Stack>
              ))
            ) : (
              <Typography sx={{ fontSize: '0.8rem', color: c.textSubtle }}>
                Пока всё спокойно.
              </Typography>
            )}
          </Stack>
        </>
      )}
    </Box>
  );
};

/** Эталон и схема ученика под одним сценарием и одними решениями. */
export const Compare = ({ r, A }: { r: Analysis; A: Adapted }) => {
  const { L, st, bk, scnText } = useLab();
  const { c } = useTokens();
  if (st.interview) return null;
  const MAIN = L.kpiFlows.find((f) => f.id === L.mainFlow) || L.kpiFlows[L.kpiFlows.length - 1];
  const line = (x: Analysis) => {
    const f = x.flows.find((q) => q.id === MAIN.id);
    if (!x.m.routed)
      return (
        <Box component="span" sx={{ color: c.danger }}>
          схема не достроена: часть потоков не доходит до данных
        </Box>
      );
    const good = x.m.served >= 1 && x.m.maxU <= 0.9;
    return (
      <>
        <Box component="span" sx={{ color: good ? c.success : c.danger, fontWeight: 600 }}>
          выдерживает {pct(x.m.served)}, пик загрузки {pct(x.m.maxU)}
        </Box>
        {` · ${MAIN.label.toLowerCase()} ${f && f.ok ? ms(f.lat) : '—'} · ${money(x.m.cost)}/мес · сложность ${dec1(x.m.cx)}`}
      </>
    );
  };
  const cell = {
    p: 1.25,
    borderRadius: `${radius.md}px`,
    border: `1px solid ${c.border}`,
    bgcolor: c.surface,
    minWidth: 0,
    fontSize: '0.8rem',
    lineHeight: 1.5,
  } as const;
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1, mb: 1 }}>
      <Box sx={{ ...cell, borderColor: A.ok ? c.border : c.danger }}>
        <Typography sx={{ fontWeight: 700, fontSize: '0.82rem' }}>
          {A.original
            ? bk('📘 Эталон: оригинал из книги', '📘 Эталон: типовая схема')
            : `🔧 Эталон: адаптация под ${scnText()}`}
        </Typography>
        <Box sx={{ color: c.textMuted }}>{line(A.r)}</Box>
        {A.original ? (
          <Typography sx={{ fontSize: '0.76rem', color: c.textSubtle, mt: 0.5 }}>
            При этом сценарии {bk('схема из книги', 'типовая схема')} выдерживает нагрузку без
            изменений.
          </Typography>
        ) : (
          <Reveal
            q={
              <Box sx={{ fontSize: '0.78rem' }}>
                {bk('Чем отличается от книги', 'Чем отличается от типовой схемы')} (
                {A.changes.length})
              </Box>
            }
          >
            <Box component="ul" sx={{ m: 0, pl: 2.25, fontSize: '0.78rem' }}>
              {A.changes.map((x) => (
                <li key={x}>{T(x)}</li>
              ))}
            </Box>
            <Typography sx={{ fontSize: '0.76rem', mt: 0.5 }}>
              {bk('Оригинал из книги', 'Типовая схема')} здесь: {line(A.before)}
            </Typography>
          </Reveal>
        )}
        {!A.ok && (
          <Typography sx={{ fontSize: '0.78rem', color: c.danger, mt: 0.5 }}>
            ⛔ Даже адаптированный эталон не выдерживает. Упёрлись:{' '}
            {A.blockers.map((x) => `«${x.name}» ${pct(x.util)} (${x.limit})`).join(', ')}. Нужно:{' '}
            {[...new Set(A.blockers.map((x) => x.need))].join('; ')}.
          </Typography>
        )}
      </Box>
      <Box sx={cell}>
        <Typography sx={{ fontWeight: 700, fontSize: '0.82rem' }}>🧩 Твоя схема</Typography>
        <Box sx={{ color: c.textMuted }}>{st.graph.nodes.length ? line(r) : 'карта пустая'}</Box>
      </Box>
    </Box>
  );
};

/** Сценарий нагрузки прямо над картой: пик, длительность, рост. Ползунок ходит по stops. */
export const ScenarioBar = ({ compact }: { compact?: boolean }) => {
  const { L, st, setSt, scnVal } = useLab();
  const { c } = useTokens();
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: compact
          ? 'repeat(auto-fit, minmax(150px, 1fr))'
          : 'repeat(auto-fit, minmax(170px, 1fr))',
        columnGap: 2,
        rowGap: 0.5,
        flex: 1,
        minWidth: 0,
      }}
    >
      {L.scenario.map((x) => {
        const v = st.deep.params[x.id],
          i = Math.max(0, x.stops.indexOf(v));
        return (
          <Tooltip key={x.id} title={T(x.hint)} placement="top">
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                <Typography sx={{ fontSize: '0.72rem', color: c.textSubtle }} noWrap>
                  {x.label}
                </Typography>
                <Typography
                  sx={{ fontSize: '0.8rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                >
                  {scnVal(x, v)}
                </Typography>
              </Stack>
              <Slider
                size="small"
                min={0}
                max={x.stops.length - 1}
                step={1}
                value={i}
                onChange={(_e, k) =>
                  setSt((s) => ({
                    ...s,
                    deep: { ...s.deep, params: { ...s.deep.params, [x.id]: x.stops[k as number] } },
                  }))
                }
                slotProps={{ input: { 'aria-label': x.label } }}
                sx={{ py: 0.75, mt: -0.25 }}
              />
            </Box>
          </Tooltip>
        );
      })}
    </Box>
  );
};
