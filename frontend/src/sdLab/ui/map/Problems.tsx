/**
 * Проблемы углубления: у каждой — условие, ползунки, варианты решения с пояснением или ссылка на настройки
 * блока на карте, и «как сказать на интервью». Решённая проблема подсвечена.
 */
import { Box, Button, Stack, Typography } from '@mui/material';
import { CheckCircle, Tune } from '@mui/icons-material';
import { radius, useTokens } from '../../../theme/tokens';
import { plural } from '../../kit';
import type { Analysis } from '../../types';
import { fmt } from '../format';
import { RangeRow, Reveal, T } from '../kit';
import { useLab } from '../useLab';
import type { Problem } from '../labTypes';

const Settings = ({ p, r, onOpen }: { p: Problem; r: Analysis; onOpen: (id: string) => void }) => {
  const { L, st } = useLab();
  const { c } = useTokens();
  const t = p.settings!,
    g = st.graph.nodes.find((x) => x.type === t),
    n = g && r.nodes[g.id],
    def = L.blocks[t];
  if (!n || !g)
    return (
      <Typography sx={{ fontSize: '0.82rem', color: c.textMuted }}>
        «{def.name}» нет на карте.
      </Typography>
    );
  const cfg = n.cfg;
  const key =
    Number(cfg.shards) > 1 && def.shardKeys
      ? `, ключ ${def.shardKeys.find((k) => k.v === cfg.shardKey)?.label}`
      : '';
  const now =
    def.tune === 'kafka'
      ? `${cfg.brokers} брок., ${plural(String(cfg.partitions), 'партиция', 'партиции', 'партиций')}, RF ${cfg.rf}`
      : def.tune === 'rabbit'
        ? `${cfg.queues} очеред.`
        : `${cfg.shards} шард.${key}, реплик ${cfg.replicas}`;
  return (
    <Box>
      <Typography sx={{ fontSize: '0.82rem', color: c.textMuted, mb: 1 }}>
        Сейчас: {now}. Загрузка {Math.round(n.util * 100)}%.
      </Typography>
      <Button size="small" variant="outlined" startIcon={<Tune />} onClick={() => onOpen(g.id)}>
        Настроить {def.name}
      </Button>
    </Box>
  );
};

const solvedBySettings = (
  L: ReturnType<typeof useLab>['L'],
  p: Problem,
  r: Analysis,
  graph: { nodes: { id: string; type: string }[] },
) => {
  const g = graph.nodes.find((x) => x.type === p.settings),
    n = g && r.nodes[g.id];
  if (!n) return false;
  const def = L.blocks[p.settings!];
  return (
    n.util <= 0.9 &&
    !(def.shardKeys || []).some((k) => k.skew && k.v === n.cfg.shardKey && Number(n.cfg.shards) > 1)
  );
};

export const Problems = ({ r, onOpen }: { r: Analysis; onOpen: (id: string) => void }) => {
  const { L, st, setSt } = useLab();
  const { c } = useTokens();
  const D = st.deep;
  const setParam = (id: string, v: number) =>
    setSt((s) => ({ ...s, deep: { ...s.deep, params: { ...s.deep.params, [id]: v } } }));
  return (
    <Box sx={{ mt: 3 }}>
      <Typography component="h3" sx={{ fontWeight: 700, fontSize: '1.15rem', mb: 1.5 }}>
        Проблемы углубления
      </Typography>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'repeat(2, minmax(0, 1fr))',
            xl: 'repeat(3, minmax(0, 1fr))',
          },
          gap: 1.5,
        }}
      >
        {L.problems.map((p, i) => {
          const cur = p.options?.find((o) => o.v === D.choices[p.key!]);
          const solved = p.options ? cur !== p.options[0] : solvedBySettings(L, p, r, st.graph);
          return (
            <Box
              component="article"
              key={p.id}
              sx={{
                p: 2,
                borderRadius: `${radius.lg}px`,
                border: `1px solid ${solved ? `color-mix(in srgb, ${c.success} 45%, transparent)` : c.border}`,
                bgcolor: c.surface,
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                minWidth: 0,
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <Box
                  sx={{
                    width: 26,
                    height: 26,
                    flex: '0 0 auto',
                    borderRadius: '50%',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    bgcolor: solved ? c.successSoft : c.surface2,
                    color: solved ? c.success : c.textMuted,
                  }}
                >
                  {solved ? <CheckCircle sx={{ fontSize: 18 }} /> : i + 1}
                </Box>
                <Typography component="h4" sx={{ fontWeight: 700, fontSize: '0.95rem' }}>
                  {p.icon} {p.title}
                </Typography>
              </Stack>
              <Typography sx={{ fontSize: '0.86rem', color: c.textMuted, lineHeight: 1.55 }}>
                {T(p.problem)}
              </Typography>
              {(p.params || []).map((x) => (
                <RangeRow
                  key={x.id}
                  id={x.id}
                  label={x.label}
                  value={D.params[x.id]}
                  shown={`${fmt(D.params[x.id])} ${x.unit}`}
                  min={x.min}
                  max={x.max}
                  step={x.step}
                  onChange={(v) => setParam(x.id, v)}
                />
              ))}
              {p.hint && (
                <Typography sx={{ fontSize: '0.8rem', color: c.textSubtle }}>
                  {T(p.hint)}
                </Typography>
              )}
              {p.options ? (
                <>
                  <Box
                    role="radiogroup"
                    aria-label={`Решение: ${p.title}`}
                    sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}
                  >
                    {p.options.map((o) => {
                      const on = o === cur;
                      return (
                        <Box
                          key={o.v}
                          component="button"
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() =>
                            setSt((s) => ({
                              ...s,
                              deep: { ...s.deep, choices: { ...s.deep.choices, [p.key!]: o.v } },
                            }))
                          }
                          sx={{
                            all: 'unset',
                            cursor: 'pointer',
                            px: 1.25,
                            py: 0.75,
                            borderRadius: `${radius.md}px`,
                            border: `1px solid ${on ? c.accent : c.border}`,
                            bgcolor: on ? c.accentSoft : 'transparent',
                            fontSize: '0.84rem',
                            fontWeight: on ? 650 : 500,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                            '&:hover': { borderColor: c.accent },
                            '&:focus-visible': {
                              outline: `2px solid ${c.accent}`,
                              outlineOffset: 1,
                            },
                          }}
                        >
                          <Box
                            sx={{
                              width: 14,
                              height: 14,
                              borderRadius: '50%',
                              border: `2px solid ${on ? c.accent : c.borderStrong}`,
                              boxShadow: on ? `inset 0 0 0 3px ${c.surface}` : 'none',
                              bgcolor: on ? c.accent : 'transparent',
                              flex: '0 0 auto',
                            }}
                          />
                          <span>
                            {o.label}
                            {o.ext ? ' 🧪' : ''}
                          </span>
                        </Box>
                      );
                    })}
                  </Box>
                  {cur && !st.interview && (
                    <Typography
                      sx={{
                        fontSize: '0.8rem',
                        color: c.textMuted,
                        p: 1,
                        borderRadius: `${radius.sm}px`,
                        bgcolor: c.surface2,
                      }}
                    >
                      {T(cur.note)}
                    </Typography>
                  )}
                </>
              ) : (
                <Settings p={p} r={r} onOpen={onOpen} />
              )}
              {!st.interview && (
                <Box sx={{ mt: 'auto', pt: 0.5 }}>
                  <Reveal q={<Box sx={{ fontSize: '0.82rem' }}>🗣️ Как сказать на интервью</Box>}>
                    {T(p.say)}
                  </Reveal>
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};
