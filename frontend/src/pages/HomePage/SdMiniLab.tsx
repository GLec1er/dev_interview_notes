import { useId, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { fonts } from '../../theme/tokens';
import { screen, screenFrameSx } from './screen';

/** Шаги ползунка нагрузки, запросов в секунду. */
const STEPS = [500, 1_000, 2_000, 4_000, 8_000, 12_000, 20_000];
/** Доля чтений, которую кэш снимает с базы. */
const HIT_RATE = 0.9;

interface Node {
  id: string;
  label: string;
  note: string;
  cap: number;
  load: (rps: number, cache: boolean) => number;
  needsCache?: boolean;
}

const NODES: Node[] = [
  { id: 'lb', label: 'Балансировщик', note: 'L7', cap: 50_000, load: (rps) => rps },
  { id: 'api', label: 'API', note: '×3 инстанса', cap: 15_000, load: (rps) => rps },
  { id: 'cache', label: 'Redis', note: 'кэш чтений', cap: 80_000, load: (rps) => rps, needsCache: true },
  { id: 'db', label: 'PostgreSQL', note: 'primary', cap: 3_000, load: (rps, cache) => (cache ? rps * (1 - HIT_RATE) : rps) },
];

const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU');

const statusOf = (ratio: number): 'ok' | 'hot' | 'over' => (ratio > 1 ? 'over' : ratio > 0.7 ? 'hot' : 'ok');
const COLOR = { ok: screen.green, hot: screen.amber, over: screen.red } as const;

/**
 * Мини-версия симулятора System Design: двигаешь нагрузку и включаешь кэш — видно, какой узел
 * становится узким местом. Числа условные, но порядок величин честный.
 */
export const SdMiniLab = () => {
  const [step, setStep] = useState(2);
  const [cache, setCache] = useState(false);
  const sliderId = useId();
  const rps = STEPS[step];

  const rows = NODES.map((node) => {
    const off = node.needsCache && !cache;
    const load = off ? 0 : node.load(rps, cache);
    const ratio = load / node.cap;
    return { node, off, load, ratio, status: statusOf(ratio) };
  });
  const bottleneck = rows.filter((r) => r.status === 'over').sort((a, b) => b.ratio - a.ratio)[0];

  const hot = rows.find((r) => r.status === 'hot');

  let verdict: string;
  if (!bottleneck) verdict = hot ? `Держит, но ${hot.node.label} уже на пределе.` : 'Система справляется. Добавьте нагрузку.';
  else if (bottleneck.node.id === 'db' && !cache) verdict = 'Узкое место — PostgreSQL. Включите кэш чтений.';
  else if (bottleneck.node.id === 'api') verdict = 'Узкое место — API. Нужно больше инстансов или очередь.';
  else verdict = `Узкое место — ${bottleneck.node.label}.`;

  return (
    <Box sx={{ ...screenFrameSx, p: { xs: 1.5, sm: 2 } }}>
      <Box
        role="list"
        aria-label="Узлы системы и их нагрузка"
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: 1, sm: 1.25 },
          position: 'relative',
        }}
      >
        {rows.map(({ node, off, load, ratio, status }, i) => (
          <Box
            key={node.id}
            role="listitem"
            aria-label={off ? `${node.label}: выключен` : `${node.label}: ${Math.round(ratio * 100)}% мощности`}
            sx={{
              position: 'relative',
              minWidth: 0,
              p: 1.25,
              borderRadius: '10px',
              border: `1px ${off ? 'dashed' : 'solid'} ${off ? screen.border : status === 'over' ? screen.red : screen.borderStrong}`,
              bgcolor: off ? 'transparent' : status === 'over' ? '#3a211b' : screen.panel,
              opacity: off ? 0.55 : 1,
              transition: 'background-color .25s, border-color .25s, opacity .25s',
              // стрелка к следующему узлу — только когда узлы в один ряд
              '&::after': i < NODES.length - 1 ? {
                content: '""', display: { xs: 'none', sm: 'block' }, position: 'absolute', top: '50%', right: -11,
                width: 8, height: 8, borderTop: `1.5px solid ${screen.subtle}`, borderRight: `1.5px solid ${screen.subtle}`,
                transform: 'translateY(-50%) rotate(45deg)',
              } : undefined,
            }}
          >
            <Typography sx={{ fontFamily: fonts.mono, fontSize: '0.74rem', fontWeight: 600, color: screen.text, overflowWrap: 'anywhere' }}>
              {node.label}
            </Typography>
            <Typography sx={{ fontSize: '0.68rem', color: screen.subtle, mb: 1 }}>{node.note}</Typography>
            <Box sx={{ height: 5, borderRadius: 3, bgcolor: screen.border, overflow: 'hidden' }}>
              <Box
                sx={{
                  height: '100%', width: `${Math.min(100, ratio * 100)}%`, bgcolor: COLOR[status], borderRadius: 3,
                  '@media (prefers-reduced-motion: no-preference)': { transition: 'width .35s ease, background-color .25s' },
                }}
              />
            </Box>
            <Typography sx={{ mt: 0.75, fontFamily: fonts.mono, fontSize: '0.68rem', color: off ? screen.subtle : COLOR[status] }}>
              {off ? 'выключен' : status === 'over' ? `${fmt(load)} rps · перегруз` : `${fmt(load)} rps`}
            </Typography>
          </Box>
        ))}
      </Box>

      <Box sx={{ mt: 2, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) auto' }, gap: { xs: 1.5, sm: 2 }, alignItems: 'center' }}>
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 0.25 }}>
            <Typography component="label" htmlFor={sliderId} sx={{ fontSize: '0.76rem', color: screen.muted }}>
              Нагрузка
            </Typography>
            <Typography sx={{ fontFamily: fonts.mono, fontSize: '0.8rem', fontWeight: 600, color: screen.text }}>{fmt(rps)} rps</Typography>
          </Box>
          <Box
            component="input"
            id={sliderId}
            type="range"
            min={0}
            max={STEPS.length - 1}
            step={1}
            value={step}
            aria-valuetext={`${fmt(rps)} запросов в секунду`}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setStep(Number(e.target.value))}
            sx={{ width: '100%', m: 0, accentColor: screen.accent, cursor: 'pointer', height: 24 }}
          />
        </Box>
        <Box
          component="button"
          type="button"
          aria-pressed={cache}
          onClick={() => setCache(!cache)}
          sx={{
            all: 'unset', boxSizing: 'border-box', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 1,
            justifySelf: 'start', minHeight: 36, px: 1.25, borderRadius: '9px', fontSize: '0.78rem', fontWeight: 600,
            color: cache ? '#2d1f15' : screen.muted, bgcolor: cache ? screen.accent : 'transparent',
            border: `1px solid ${cache ? screen.accent : screen.borderStrong}`,
            '&:hover': { borderColor: screen.accent },
            '&:focus-visible': { outline: `2px solid ${screen.accent}`, outlineOffset: 2 },
          }}
        >
          <Box
            aria-hidden
            sx={{ width: 26, height: 14, borderRadius: 7, p: '2px', boxSizing: 'border-box', bgcolor: cache ? '#2d1f15' : screen.border, display: 'flex', justifyContent: cache ? 'flex-end' : 'flex-start' }}
          >
            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: cache ? screen.accent : screen.subtle }} />
          </Box>
          Кэш Redis
        </Box>
      </Box>

      <Typography
        role="status"
        aria-live="polite"
        sx={{
          mt: 1.5, pt: 1.25, borderTop: `1px solid ${screen.border}`, fontSize: '0.82rem', lineHeight: 1.45,
          color: bottleneck ? screen.red : hot ? screen.amber : screen.green, display: 'flex', gap: 0.75, alignItems: 'baseline',
        }}
      >
        <Box component="span" aria-hidden sx={{ fontFamily: fonts.mono }}>{bottleneck || hot ? '!' : '✓'}</Box>
        {verdict}
      </Typography>
    </Box>
  );
};
