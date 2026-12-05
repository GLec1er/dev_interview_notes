import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import {
  Box,
  Button,
  Chip,
  Skeleton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { ExpandLess, ExpandMore, PublicOutlined } from '@mui/icons-material';
import { radius, useTokens } from '../../theme/tokens';
import type { CountryCount } from '../../types/jobs';
import { countries, countryName, vacancies } from './format';

/** Контуры стран (Natural Earth 110m в проекции Natural Earth) — отдельный чанк, грузится с картой. */
interface WorldMap {
  views: Record<View, [number, number, number, number]>;
  paths: Record<string, string>;
  points: Record<string, [number, number]>;
}
type View = 'world' | 'europe' | 'america';

const VIEWS: { value: View; label: string }[] = [
  { value: 'world', label: 'Мир' },
  { value: 'europe', label: 'Европа' },
  { value: 'america', label: 'Сев. Америка' },
];
const TOP = 12;
const HIDDEN_KEY = 'jobs.map.hidden';

/** Рамка вида с пропорциями всей карты: приближение не сплющивает и не оставляет полей. */
const viewBox = (map: WorldMap, view: View) => {
  const [, , ww, wh] = map.views.world;
  const [x, y, w, h] = map.views[view];
  const ratio = ww / wh;
  const width = Math.max(w, h * ratio);
  const height = width / ratio;
  return [x + (w - width) / 2, y + (h - height) / 2, width, height];
};

const readHidden = () => {
  try {
    return localStorage.getItem(HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
};

export const CountryMap = ({
  counts,
  withoutCountry,
  selected,
  onToggle,
  onClear,
}: {
  counts: CountryCount[];
  withoutCountry: number;
  selected: string[];
  onToggle: (code: string) => void;
  onClear: () => void;
}) => {
  const { c } = useTokens();
  const [map, setMap] = useState<WorldMap | null>(null);
  const [view, setView] = useState<View>('world');
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
  const [hidden, setHidden] = useState(readHidden);
  const [all, setAll] = useState(false);

  useEffect(() => {
    if (hidden || map) return;
    let alive = true;
    void import('./worldMap.json').then((m) => alive && setMap(m.default as unknown as WorldMap));
    return () => {
      alive = false;
    };
  }, [hidden, map]);

  const byCode = useMemo(() => new Map(counts.map((x) => [x.country, x.count])), [counts]);
  const max = Math.max(1, ...counts.map((x) => x.count));
  const total = counts.reduce((n, x) => n + x.count, 0);

  const toggleHidden = () => {
    setHidden((h) => {
      try {
        localStorage.setItem(HIDDEN_KEY, h ? '0' : '1');
      } catch {
        /* приватный режим: просто не запомним */
      }
      return !h;
    });
  };

  // Логарифм: США с сотнями вакансий не должны «выбелить» все остальные страны
  const fill = (code: string) => {
    if (selected.includes(code)) return { fill: c.accent, opacity: 1 };
    const n = byCode.get(code) ?? 0;
    if (!n) return { fill: c.surface2, opacity: 1 };
    return { fill: c.accent, opacity: 0.18 + (0.62 * Math.log(n + 1)) / Math.log(max + 1) };
  };

  const interactive = (code: string) => {
    const n = byCode.get(code) ?? 0;
    if (!n && !selected.includes(code)) return {};
    return {
      role: 'button',
      tabIndex: 0,
      'aria-label': `${countryName(code)}: ${vacancies(n)}`,
      'aria-pressed': selected.includes(code),
      style: { cursor: 'pointer', outline: 'none' },
      onClick: () => onToggle(code),
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle(code);
        }
      },
      onMouseMove: (e: MouseEvent) => {
        const box = (e.currentTarget as SVGElement).ownerSVGElement?.getBoundingClientRect();
        if (box) setHover({ code, x: e.clientX - box.left, y: e.clientY - box.top });
      },
      onMouseLeave: () => setHover(null),
    };
  };

  const chips = [
    ...selected.filter((s) => !byCode.has(s)).map((country) => ({ country, count: 0 })),
    ...counts,
  ];
  const shown = all ? chips : chips.filter((x, i) => i < TOP || selected.includes(x.country));
  const vb = map ? viewBox(map, view) : null;
  const dot = vb ? vb[2] / 160 : 0;

  return (
    <Box
      component="section"
      aria-label="Вакансии по странам"
      sx={{
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        alignItems="center"
        justifyContent="space-between"
        useFlexGap
        flexWrap="wrap"
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <PublicOutlined fontSize="small" sx={{ color: c.textMuted }} />
          <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 650 }}>
            Где вакансии
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {counts.length
              ? `${countries(counts.length)} — нажмите на страну, чтобы оставить только её`
              : 'нет вакансий со страной'}
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1} alignItems="center">
          {!hidden && (
            <ToggleButtonGroup
              exclusive
              size="small"
              value={view}
              onChange={(_, v: View | null) => v && setView(v)}
              aria-label="Масштаб карты"
            >
              {VIEWS.map((v) => (
                <ToggleButton key={v.value} value={v.value} sx={{ px: 1.25, py: 0.25 }}>
                  {v.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          )}
          <Button
            size="small"
            color="inherit"
            onClick={toggleHidden}
            endIcon={hidden ? <ExpandMore /> : <ExpandLess />}
          >
            {hidden ? 'Карта' : 'Скрыть'}
          </Button>
        </Stack>
      </Stack>

      {/* На широком экране список стран справа от карты: блок ниже и не занимает весь экран */}
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          mt: 1.5,
          alignItems: 'start',
          gridTemplateColumns: { xs: '1fr', lg: hidden ? '1fr' : 'minmax(0, 1fr) 300px' },
        }}
      >
        {!hidden && (
          <Box sx={{ position: 'relative' }}>
            {map && vb ? (
              <Box
                component="svg"
                viewBox={vb.join(' ')}
                role="group"
                aria-label="Карта мира"
                sx={{
                  display: 'block',
                  width: '100%',
                  height: 'auto',
                  aspectRatio: `${vb[2]} / ${vb[3]}`,
                  '& [role=button]:focus-visible': { stroke: c.text, strokeWidth: 1.5 },
                }}
              >
                {Object.entries(map.paths).map(([code, d]) => {
                  const f = fill(code);
                  return (
                    <path
                      key={code}
                      d={d}
                      fill={f.fill}
                      fillOpacity={f.opacity}
                      stroke={selected.includes(code) ? c.text : c.borderStrong}
                      strokeWidth={selected.includes(code) ? 1.2 : 0.5}
                      vectorEffect="non-scaling-stroke"
                      {...interactive(code)}
                    />
                  );
                })}
                {Object.entries(map.points)
                  .filter(([code]) => byCode.has(code) || selected.includes(code))
                  .map(([code, [x, y]]) => {
                    const f = fill(code);
                    return (
                      <circle
                        key={code}
                        cx={x}
                        cy={y}
                        r={dot}
                        fill={f.fill}
                        fillOpacity={Math.max(f.opacity, 0.6)}
                        stroke={c.text}
                        strokeWidth={0.6}
                        vectorEffect="non-scaling-stroke"
                        {...interactive(code)}
                      />
                    );
                  })}
              </Box>
            ) : (
              <Skeleton
                variant="rounded"
                sx={{ width: '100%', height: 'auto', aspectRatio: '1000 / 436' }}
              />
            )}
            {hover && (
              <Box
                role="tooltip"
                sx={{
                  position: 'absolute',
                  left: hover.x + 12,
                  top: hover.y + 12,
                  px: 1,
                  py: 0.5,
                  borderRadius: 1,
                  pointerEvents: 'none',
                  backgroundColor: c.text,
                  color: c.bg,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  zIndex: 1,
                }}
              >
                <strong>{countryName(hover.code)}</strong> ·{' '}
                {vacancies(byCode.get(hover.code) ?? 0)}
                {total > 0 && ` (${Math.round(((byCode.get(hover.code) ?? 0) / total) * 100)}%)`}
              </Box>
            )}
          </Box>
        )}

        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" alignItems="center">
          {shown.map((x) => {
            const on = selected.includes(x.country);
            return (
              <Chip
                key={x.country}
                size="small"
                clickable
                color={on ? 'primary' : 'default'}
                variant={on ? 'filled' : 'outlined'}
                label={`${countryName(x.country)} · ${x.count}`}
                onClick={() => onToggle(x.country)}
                onDelete={on ? () => onToggle(x.country) : undefined}
                aria-pressed={on}
              />
            );
          })}
          {chips.length > TOP && (
            <Button size="small" onClick={() => setAll((v) => !v)}>
              {all ? 'Свернуть' : `Все страны (${chips.length})`}
            </Button>
          )}
          {selected.length > 0 && (
            <Button size="small" color="inherit" onClick={onClear}>
              Сбросить страны
            </Button>
          )}
          {withoutCountry > 0 && selected.length === 0 && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: 'block', mt: 0.5, width: '100%' }}
            >
              Ещё {vacancies(withoutCountry)} без страны: «Remote», «Worldwide», «Europe». Они
              пропадут, если выбрать страну.
            </Typography>
          )}
        </Stack>
      </Box>
    </Box>
  );
};
