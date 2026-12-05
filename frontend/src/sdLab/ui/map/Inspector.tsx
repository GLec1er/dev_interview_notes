/**
 * Детали выбранного блока: нагрузка и почему такая, настройки (шарды, реплики, партиции…) с подбором под
 * нагрузку, какие потоки идут, плюсы и минусы, когда брать, стрелки блока.
 */
import { Box, Button, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { AutoFixHigh, Close, DeleteOutline } from '@mui/icons-material';
import { radius, useTokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/theme-context';
import * as E from '../../engine';
import type { Analysis, GraphNode, NodeState, TuneOpt } from '../../types';
import { fmt, level, ms, pct } from '../format';
import { Reveal, T } from '../kit';
import { useLab } from '../useLab';
import type { UiBlock } from '../labTypes';
import { CAT, blockColor } from './blockMeta';
import { BlockIcon } from './blockVisual';
import { FitInfo } from './Palette';

type Opt = { v: string | number; label: string; note?: string };
const tuneOpts = (f: (typeof E.TUNE)[keyof typeof E.TUNE][number], def: UiBlock): Opt[] =>
  (E.optsOf(f, def) as TuneOpt[]).map((o) =>
    typeof o === 'object' ? o : { v: o, label: String(o) },
  );

const H5 = ({ children, color }: { children: React.ReactNode; color?: string }) => (
  <Typography
    component="h5"
    sx={{
      fontSize: '0.72rem',
      fontWeight: 700,
      letterSpacing: '0.05em',
      textTransform: 'uppercase',
      color: color || 'text.secondary',
      mt: 2,
      mb: 0.75,
    }}
  >
    {children}
  </Typography>
);

interface Props {
  g: GraphNode;
  r: Analysis;
  onClose: () => void;
  onDelete: () => void;
  onCfg: (cfg: Record<string, string | number>, note?: string) => void;
  onAutoTune: () => void;
  onDeleteEdge: (i: number) => void;
}

export const Inspector = ({ g, r, onClose, onDelete, onCfg, onAutoTune, onDeleteEdge }: Props) => {
  const { L, st, bk } = useLab();
  const { c } = useTokens();
  const { mode } = useTheme();
  const n: NodeState | undefined = r.nodes[g.id];
  if (!n) return null;
  const b = L.blocks[g.type];
  const unit = L.unit || 'rps';
  const col = blockColor(b, mode);
  const flows = r.flows.filter((f) => n.flows[f.id] > 0),
    max = Math.max(...flows.map((f) => n.flows[f.id]), 1);
  const bname = (id: string) =>
    L.blocks[st.graph.nodes.find((x) => x.id === id)?.type || '']?.name || id;
  const arrows = st.graph.edges
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.from === g.id || e.to === g.id);
  const lvColor = (u: number) => ({ ok: c.success, warn: c.warning, bad: c.danger })[level(u)];

  const setCfg = (id: string, raw: string | number) => {
    const f = E.TUNE[b.tune!].find((x) => x.id === id)!;
    const o = tuneOpts(f, b).find((x) => String(x.v) === String(raw))!;
    const cfg = { ...(g.cfg || {}), [id]: o.v };
    const t = E.tuneOf(b, cfg);
    if (b.tune === 'kafka' && (t.rf as number) > (t.brokers as number)) {
      cfg.rf = t.brokers;
      onCfg(cfg, `RF снижен до ${t.brokers}: копий партиции не может быть больше, чем брокеров.`);
    } else onCfg(cfg);
  };

  const fields = b.tune ? E.TUNE[b.tune].filter((f) => !f.when || f.when(n.cfg, b)) : [];
  return (
    <Box
      component="aside"
      aria-label={`Детали: ${b.name}`}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        minHeight: 0,
        bgcolor: c.surface,
      }}
    >
      <Stack
        direction="row"
        spacing={1.25}
        alignItems="center"
        sx={{ p: 1.5, borderBottom: `1px solid ${c.border}`, borderTop: `3px solid ${col}` }}
      >
        <Box
          sx={{
            width: 34,
            height: 34,
            display: 'grid',
            placeItems: 'center',
            borderRadius: '8px',
            bgcolor: `color-mix(in srgb, ${col} 14%, transparent)`,
          }}
        >
          <BlockIcon b={b} size={22} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography sx={{ fontWeight: 700, lineHeight: 1.2 }} noWrap>
            {b.name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {CAT[b.cat] || ''} ·{' '}
            {b.extra
              ? bk('🧪 эксперимент, в книге его нет', '🧪 эксперимент, в типовой схеме его нет')
              : bk('📘 по книге', '📘 основа')}
          </Typography>
        </Box>
        <IconButton size="small" onClick={onClose} aria-label="Закрыть детали">
          <Close fontSize="small" />
        </IconButton>
      </Stack>
      <Box
        sx={{
          p: 1.5,
          overflowY: 'auto',
          flex: 1,
          fontSize: '0.85rem',
          lineHeight: 1.55,
          '& ul': { m: 0, pl: 2.25 },
          '& li': { mb: 0.4 },
        }}
      >
        <Typography sx={{ fontSize: '0.88rem' }}>{T(b.learn.what)}</Typography>

        {!!b.cap && (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, mt: 1.5 }}>
            {[
              ['Нагрузка', `${fmt(n.load)} / ${fmt(n.capTotal || 0)} ${unit}`, undefined],
              ['Загрузка', pct(n.util), lvColor(n.util)],
              [
                b.repLabel || 'Реплик',
                `${n.rep}${!b.tune && n.rep >= n.maxRep ? ' (макс.)' : ''}`,
                undefined,
              ],
              ['Задержка', ms(((b.lat || 0) + (n.latAdd || 0)) * n.q), undefined],
            ].map(([k, v, color]) => (
              <Box
                key={k as string}
                sx={{ p: 1, borderRadius: `${radius.md}px`, bgcolor: c.surface2 }}
              >
                <Typography sx={{ fontSize: '0.7rem', color: c.textSubtle }}>{k}</Typography>
                <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color }}>
                  {v}
                </Typography>
              </Box>
            ))}
          </Box>
        )}

        {!!n.explain?.length && (
          <>
            <H5>Почему такая нагрузка</H5>
            <ul>
              {n.explain.map((t) => (
                <li key={t}>{T(t)}</li>
              ))}
              {n.limit && (
                <li style={{ color: c.danger }}>
                  Упёрся: {T(n.limit)}. Нужно: {T(n.need)}.
                </li>
              )}
            </ul>
          </>
        )}

        {!!fields.length && (
          <>
            <H5>⚙️ Настройки</H5>
            <Stack spacing={1.5}>
              {fields.map((f) => {
                const opts = tuneOpts(f, b),
                  cur = opts.find((o) => o.v === n.cfg[f.id]);
                const note =
                  (cur && b.notes?.[f.id]?.[String(cur.v)]) ||
                  cur?.note ||
                  b.hints?.[f.id] ||
                  f.hint ||
                  '';
                return (
                  <Box key={f.id}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="baseline"
                      sx={{ mb: 0.5 }}
                    >
                      <Typography sx={{ fontWeight: 600, fontSize: '0.82rem' }}>
                        {f.label}
                      </Typography>
                      <Typography
                        sx={{ fontSize: '0.68rem', color: f.book ? c.info : c.textSubtle }}
                      >
                        {f.book ? bk('📘 по книге', '📘 основа') : '🧪 эксперимент'}
                      </Typography>
                    </Stack>
                    <Box
                      role="radiogroup"
                      aria-label={f.label}
                      sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}
                    >
                      {opts.map((o) => {
                        const on = o === cur,
                          no = f.id === 'rf' && Number(o.v) > Number(n.cfg.brokers);
                        return (
                          <Tooltip
                            key={String(o.v)}
                            title={
                              no
                                ? `Копий не может быть больше, чем брокеров (${n.cfg.brokers})`
                                : ''
                            }
                          >
                            <span>
                              <Box
                                component="button"
                                type="button"
                                role="radio"
                                aria-checked={on}
                                disabled={no}
                                onClick={() => setCfg(f.id, o.v)}
                                sx={{
                                  all: 'unset',
                                  cursor: no ? 'not-allowed' : 'pointer',
                                  px: 1.1,
                                  py: 0.4,
                                  borderRadius: `${radius.sm}px`,
                                  fontSize: '0.8rem',
                                  fontWeight: on ? 700 : 500,
                                  border: `1px solid ${on ? c.accent : c.border}`,
                                  bgcolor: on ? c.accentSoft : c.surface,
                                  color: no ? c.textSubtle : on ? c.accent : c.text,
                                  opacity: no ? 0.5 : 1,
                                  '&:hover': !no ? { borderColor: c.accent } : {},
                                  '&:focus-visible': {
                                    outline: `2px solid ${c.accent}`,
                                    outlineOffset: 1,
                                  },
                                }}
                              >
                                {o.label}
                              </Box>
                            </span>
                          </Tooltip>
                        );
                      })}
                    </Box>
                    {note && (
                      <Typography sx={{ fontSize: '0.76rem', color: c.textMuted, mt: 0.5 }}>
                        {T(note)}
                      </Typography>
                    )}
                  </Box>
                );
              })}
            </Stack>
            {E.sizable(b.tune!) && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<AutoFixHigh />}
                onClick={onAutoTune}
                sx={{ mt: 1.5 }}
              >
                Подобрать под нагрузку
              </Button>
            )}
          </>
        )}

        {flows.length ? (
          <>
            <H5>Какие потоки идут</H5>
            <Stack spacing={0.6}>
              {flows.map((f) => (
                <Box
                  key={f.id}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) 90px auto',
                    alignItems: 'center',
                    gap: 1,
                    fontSize: '0.8rem',
                  }}
                >
                  <Box sx={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {f.label}
                  </Box>
                  <Box sx={{ height: 6, borderRadius: 9, bgcolor: c.surface2, overflow: 'hidden' }}>
                    <Box
                      sx={{
                        height: '100%',
                        width: `${(n.flows[f.id] / max) * 100}%`,
                        bgcolor: f.color,
                        borderRadius: 9,
                      }}
                    />
                  </Box>
                  <Box sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {fmt(n.flows[f.id])}
                  </Box>
                </Box>
              ))}
            </Stack>
          </>
        ) : (
          <Typography
            sx={{
              mt: 1.5,
              p: 1,
              borderRadius: `${radius.md}px`,
              bgcolor: n.why?.kind === 'useless' ? c.surface2 : c.warningSoft,
              fontSize: '0.82rem',
            }}
          >
            {n.why
              ? (n.why.kind === 'useless' ? '💤 ' : '🔌 ') + T(n.why.text)
              : 'Через блок не идёт ни один поток.'}
          </Typography>
        )}

        {!!b.learn.plus?.length && (
          <>
            <H5 color={c.success}>Что даёт</H5>
            <ul>
              {b.learn.plus.map((t) => (
                <li key={t}>{T(t)}</li>
              ))}
            </ul>
          </>
        )}
        {!!b.learn.minus?.length && (
          <>
            <H5 color={c.danger}>Чем платим</H5>
            <ul>
              {b.learn.minus.map((t) => (
                <li key={t}>{T(t)}</li>
              ))}
            </ul>
          </>
        )}
        {b.fit && (
          <>
            <H5>Когда брать</H5>
            <Box sx={{ p: 1.25, borderRadius: `${radius.md}px`, bgcolor: c.surface2 }}>
              <FitInfo b={b} />
            </Box>
          </>
        )}
        {!!b.learn.more?.length && (
          <Box sx={{ mt: 1.5 }}>
            {b.learn.more.map((m) => (
              <Reveal key={m.title} q={m.title}>
                <Box
                  component="dl"
                  sx={{
                    m: 0,
                    '& dt': { fontWeight: 650, color: c.text, mt: 0.75 },
                    '& dd': { m: 0 },
                  }}
                >
                  {m.items.map(([t, d]) => (
                    <Box key={t}>
                      <dt>{t}</dt>
                      <dd>{T(d)}</dd>
                    </Box>
                  ))}
                </Box>
              </Reveal>
            ))}
          </Box>
        )}
        {!!arrows.length && (
          <>
            <H5>Стрелки</H5>
            <Stack spacing={0.25}>
              {arrows.map(({ e, i }) => {
                const out = e.from === g.id,
                  other = bname(out ? e.to : e.from);
                return (
                  <Stack
                    key={i}
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ fontSize: '0.82rem' }}
                  >
                    <span>
                      {out ? '→' : '←'} {other}
                    </span>
                    <IconButton
                      size="small"
                      onClick={() => onDeleteEdge(i)}
                      aria-label={`Убрать стрелку ${out ? 'к' : 'от'} «${other}»`}
                      title="Убрать стрелку"
                    >
                      <Close sx={{ fontSize: 15 }} />
                    </IconButton>
                  </Stack>
                );
              })}
            </Stack>
          </>
        )}
        <Button
          size="small"
          color="error"
          startIcon={<DeleteOutline />}
          onClick={onDelete}
          sx={{ mt: 2 }}
        >
          Убрать с карты
        </Button>
      </Box>
    </Box>
  );
};
