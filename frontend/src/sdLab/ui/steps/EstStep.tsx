/**
 * Шаг «Оценка нагрузки»: ползунки допущений и сценария слева, расчёт по шагам справа. Наведение или фокус
 * на ползунке подсвечивает шаги, куда он входит (прямо и дальше по цепочке), а наведение на шаг — его ползунки.
 * Порт estView/renderEst/bindEst/estReach/estHighlight из public/sd-lab/lab/lab.js.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { ArrowDownwardRounded, EastRounded } from '@mui/icons-material';
import { fonts, radius, useTokens } from '../../../theme/tokens';
import { fmt } from '../format';
import { useLab } from '../useLab';
import { FlowDot, GroupTitle, LabCard, Muted, Note, RangeRow, StepHead, T } from '../kit';
import type { EstRow } from '../labTypes';
import { Pill } from './common';
import { useLabColors } from './helpers';

/** Какие шаги ползунок меняет: напрямую (uses) и дальше по цепочке (from). */
const estReach = (rows: EstRow[], id: string) => {
  const direct = rows.map((r, k) => (r.uses.includes(id) ? k : -1)).filter((k) => k >= 0);
  const all = new Set(direct);
  let grew = true;
  while (grew) {
    grew = false;
    rows.forEach((r, k) => {
      if (!all.has(k) && r.from.some((x) => all.has(x))) {
        all.add(k);
        grew = true;
      }
    });
  }
  return { direct, down: [...all].filter((k) => !direct.includes(k)).sort((x, y) => x - y) };
};

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Обёртка ползунка: подсвечивается, когда к нему относится наведённый шаг расчёта. */
const Dep = ({
  on,
  children,
  onEnter,
  onLeave,
}: {
  on: boolean;
  children: ReactNode;
  onEnter: () => void;
  onLeave: () => void;
}) => {
  const { c } = useTokens();
  return (
    <Box
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      data-on={on || undefined}
      sx={{
        borderRadius: `${radius.md}px`,
        px: 1.25,
        py: 0.5,
        mx: -1.25,
        mb: 0.75,
        transition: 'background-color .15s',
        bgcolor: on ? c.accentSoft : 'transparent',
      }}
    >
      {children}
    </Box>
  );
};

export const EstStep = () => {
  const { L, st, setSt, scn, scnVal } = useLab();
  const { c } = useTokens();
  const { color } = useLabColors();
  const E = L.estimate;
  /** Наведённый или изменённый ползунок (id) и наведённый шаг расчёта (row). */
  const [hl, setHl] = useState<{ id: string | null; row: number | null }>({ id: null, row: null });

  const d = useMemo(() => L.derive(st.est, { params: scn(), choices: {} }), [L, st.est, scn]);
  const now = useMemo(() => L.derive(st.est, { params: {}, choices: {} }), [L, st.est]);
  const rows = useMemo(() => E.rows(d), [E, d]);
  const rowsNow = useMemo(() => E.rows(now), [E, now]);
  const val = (r: EstRow) => r.v * (r.peak ? d.k : 1);
  const vals = rows.map(val);
  const nm: Record<string, string> = Object.fromEntries([
    ...E.inputs.map((i) => [i.id, i.label]),
    ...L.scenario.map((x) => [x.id, x.label]),
  ]);
  const fc = Object.fromEntries(L.flows.map((f) => [f.id, f]));

  const R = hl.id ? estReach(rows, hl.id) : null;
  const usesOn = hl.row != null ? rows[hl.row].uses : [];
  const depOn = (id: string) => hl.id === id || usesOn.includes(id);

  // Значение шага изменилось после движения ползунка: короткая вспышка фона (как .cv.chg в lab.js).
  const valRefs = useRef<(HTMLElement | null)[]>([]);
  const prev = useRef<number[] | null>(null);
  const valsKey = vals.join('|');
  useEffect(() => {
    const cur = valsKey.split('|').map(Number);
    const was = prev.current;
    prev.current = cur;
    if (!was || reduceMotion()) return;
    cur.forEach((v, k) => {
      if (Math.abs((was[k] ?? v) - v) > 1e-9 * Math.max(1, Math.abs(v)))
        valRefs.current[k]?.animate?.(
          [
            { backgroundColor: c.warningSoft, boxShadow: `0 0 0 1px ${c.warning}` },
            { backgroundColor: 'transparent', boxShadow: '0 0 0 1px transparent' },
          ],
          {
            duration: 900,
            easing: 'ease-out',
          },
        );
    });
  }, [valsKey, c.warningSoft, c.warning]);

  const affects = (id: string) => {
    const r = estReach(rows, id);
    const idle = id === 'hours' && d.flash === 1;
    if (!r.direct.length) return <Muted small>в расчёт не входит</Muted>;
    return (
      <Stack
        direction="row"
        flexWrap="wrap"
        useFlexGap
        spacing={0.5}
        alignItems="center"
        sx={{ fontSize: '0.75rem', color: c.textSubtle, mt: 0.25 }}
      >
        <EastRounded sx={{ fontSize: 14 }} aria-hidden />
        {r.direct.map((k) => (
          <Pill key={k} color={c.accentBorder} soft={c.surface} sx={{ color: c.accent }}>
            шаг {k + 1} · {T(rows[k].short)}
          </Pill>
        ))}
        {r.down.length > 0 && <span>потом шаги {r.down.map((k) => k + 1).join(', ')}</span>}
        {idle && (
          <Box component="span" sx={{ fontStyle: 'italic' }}>
            при пике ×1 ничего не меняет
          </Box>
        )}
      </Stack>
    );
  };

  const enter = (id: string) => () => setHl({ id, row: null });
  const leave = () => setHl({ id: null, row: null });

  const setEst = (id: string, v: number) => {
    setSt((s) => ({ ...s, est: { ...s.est, [id]: v } }));
    setHl({ id, row: null });
  };
  const setScn = (id: string, v: number) => {
    setSt((s) => ({ ...s, deep: { ...s.deep, params: { ...s.deep.params, [id]: v } } }));
    setHl({ id, row: null });
  };

  const toMap = L.flows
    .map((f) => ({ f, k: rows.findIndex((r) => (r.flows || []).includes(f.id)) }))
    .filter((x) => x.k >= 0);

  return (
    <Box>
      <StepHead intro={E.intro} />

      <LabCard sx={{ mb: 2 }} tone="accent">
        <GroupTitle first>Что уходит на карту</GroupTitle>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
            gap: 1,
            mb: 1.5,
          }}
        >
          {toMap.map(({ f, k }) => (
            <Box
              key={f.id}
              sx={{
                border: `1px solid ${c.border}`,
                borderRadius: `${radius.lg}px`,
                px: 1.5,
                py: 1.1,
                bgcolor: c.surface,
                minWidth: 0,
              }}
            >
              <Stack
                direction="row"
                spacing={0.75}
                alignItems="center"
                sx={{ fontSize: '0.8rem', color: c.textMuted, minWidth: 0 }}
              >
                <FlowDot color={color(f.color)} />
                <Box
                  component="span"
                  sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {T(f.label)}
                </Box>
              </Stack>
              <Typography
                data-testid={`tomap-${f.id}`}
                sx={{
                  fontSize: '1.3rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  mt: 0.25,
                  letterSpacing: '-0.01em',
                }}
              >
                {fmt(vals[k])}/с
              </Typography>
              <Typography sx={{ fontSize: '0.72rem', color: c.textSubtle }}>
                шаг {k + 1} расчёта
              </Typography>
            </Box>
          ))}
        </Box>
        <Note>{T(E.conclusion(d))}</Note>
      </LabCard>

      <LabCard>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1fr) minmax(0,1.4fr)' },
            gap: { xs: 3, md: 4 },
            alignItems: 'start',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <GroupTitle first>1. Допущения о бизнесе</GroupTitle>
            <Muted small sx={{ mb: 1 }}>
              Задают обычный день. Наведи на ползунок: справа подсветятся шаги, куда он входит.
            </Muted>
            {E.inputs.map((i) => {
              const v = st.est[i.id];
              return (
                <Dep key={i.id} on={depOn(i.id)} onEnter={enter(i.id)} onLeave={leave}>
                  <RangeRow
                    id={`est-${i.id}`}
                    label={T(i.label)}
                    value={v}
                    shown={`${fmt(v)} ${i.unit}`.trim()}
                    min={i.min}
                    max={i.max}
                    step={i.step}
                    onChange={(x) => setEst(i.id, x)}
                  />
                  {affects(i.id)}
                </Dep>
              );
            })}

            <GroupTitle>2. Сценарий нагрузки</GroupTitle>
            <Muted small sx={{ mb: 1 }}>
              {T(E.scnNote || 'Умножает обычный день: рост бизнеса и пик распродажи.')} По этим
              числам считаются карта, узкие места и эталон во всей главе.
            </Muted>
            {L.scenario.map((x) => {
              // Ползунок сценария ходит по stops (1, 2, 5, 10 …), чтобы и ×2, и ×1000 были под рукой.
              const v = st.deep.params[x.id];
              const i = Math.max(0, x.stops.indexOf(v));
              return (
                <Dep key={x.id} on={depOn(x.id)} onEnter={enter(x.id)} onLeave={leave}>
                  <RangeRow
                    id={`scn-${x.id}`}
                    label={T(x.label)}
                    value={i}
                    shown={scnVal(x, v)}
                    min={0}
                    max={x.stops.length - 1}
                    step={1}
                    onChange={(k) => setScn(x.id, x.stops[k])}
                    hint={T(x.hint)}
                  />
                  {affects(x.id)}
                </Dep>
              );
            })}
          </Box>

          <Box sx={{ minWidth: 0 }}>
            <GroupTitle first>3. Расчёт по шагам</GroupTitle>
            <Muted small sx={{ mb: 1.5 }}>
              Каждый шаг берёт результат предыдущего, в формулу подставлены твои числа.
            </Muted>
            <Box>
              {rows.map((r, k) => {
                const base = rowsNow[k].v,
                  scnDiff = Math.abs(base - val(r)) > 1e-9 * Math.max(1, base);
                const direct = !!R && R.direct.includes(k),
                  down = !!R && R.down.includes(k),
                  dim = !!R && !direct && !down;
                return (
                  <Fragment key={k}>
                    {k > 0 && (
                      <Box
                        aria-hidden
                        sx={{ display: 'flex', pl: 1.75, py: 0.25, color: c.textSubtle }}
                      >
                        <ArrowDownwardRounded sx={{ fontSize: 14 }} />
                      </Box>
                    )}
                    <Box
                      data-row={k}
                      data-hl={direct ? 'direct' : down ? 'down' : dim ? 'dim' : undefined}
                      onPointerEnter={() => setHl({ id: null, row: k })}
                      onPointerLeave={leave}
                      sx={{
                        border: `1px ${down ? 'dashed' : 'solid'} ${direct || down ? c.accent : c.border}`,
                        bgcolor: direct ? c.accentSoft : c.surface,
                        opacity: dim ? 0.38 : 1,
                        borderRadius: `${radius.lg}px`,
                        px: 1.5,
                        py: 1.25,
                        transition: 'opacity .15s, background-color .15s, border-color .15s',
                      }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Box
                          component="span"
                          sx={{
                            flex: '0 0 auto',
                            width: 22,
                            height: 22,
                            borderRadius: '50%',
                            bgcolor: c.accent,
                            color: c.onAccent,
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          {k + 1}
                        </Box>
                        <Typography
                          sx={{
                            flex: 1,
                            minWidth: 0,
                            fontWeight: 600,
                            fontSize: '0.9rem',
                            lineHeight: 1.35,
                          }}
                        >
                          {T(r.label)}
                        </Typography>
                        <Box
                          component="span"
                          ref={(el: HTMLElement | null) => {
                            valRefs.current[k] = el;
                          }}
                          data-testid={`est-val-${k}`}
                          sx={{
                            fontWeight: 700,
                            fontSize: '1.05rem',
                            whiteSpace: 'nowrap',
                            fontVariantNumeric: 'tabular-nums',
                            px: 0.75,
                            py: 0.1,
                            borderRadius: `${radius.sm}px`,
                          }}
                        >
                          {fmt(val(r))}
                          {r.peak ? '/с' : ''}
                        </Box>
                      </Stack>
                      <Box
                        data-testid={`est-calc-${k}`}
                        sx={{
                          fontFamily: fonts.mono,
                          fontSize: '0.78rem',
                          lineHeight: 1.55,
                          mt: 1,
                          mb: 0.75,
                          px: 1,
                          py: 0.6,
                          bgcolor: c.codeBg,
                          borderRadius: `${radius.md}px`,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {T(r.calc(d, st.est, fmt))}
                      </Box>
                      <Muted small sx={{ mb: 0.75 }}>
                        {T(r.why)}
                      </Muted>
                      <Stack
                        direction="row"
                        flexWrap="wrap"
                        useFlexGap
                        columnGap={1.5}
                        rowGap={0.5}
                        alignItems="center"
                        sx={{ fontSize: '0.75rem', color: c.textSubtle }}
                      >
                        <Stack
                          direction="row"
                          flexWrap="wrap"
                          useFlexGap
                          spacing={0.5}
                          alignItems="center"
                        >
                          <span>из:</span>
                          {r.uses.map((u) => (
                            <Pill key={u}>{T(nm[u] ?? u)}</Pill>
                          ))}
                          {r.from.map((x) => (
                            <Pill key={'s' + x} dashed>
                              шаг {x + 1}
                            </Pill>
                          ))}
                        </Stack>
                        <Stack
                          direction="row"
                          spacing={0.5}
                          alignItems="center"
                          sx={{ color: c.accent, minWidth: 0 }}
                        >
                          {(r.flows || []).map((f) =>
                            fc[f] ? <FlowDot key={f} color={color(fc[f].color)} /> : null,
                          )}
                          <span>→ {T(r.to)}</span>
                        </Stack>
                        {scnDiff && (
                          <Box component="span" sx={{ fontStyle: 'italic' }}>
                            без сценария было бы {fmt(base)}
                            {r.peak ? '/с' : ''}
                          </Box>
                        )}
                      </Stack>
                    </Box>
                  </Fragment>
                );
              })}
            </Box>
          </Box>
        </Box>
      </LabCard>
    </Box>
  );
};
