import { useState } from 'react';
import { Box, Button, MenuItem, Select, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { SearchInput } from '../../components/ui';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { SdFilters, SdSort, SdStatus } from './catalog';

const SORTS: { v: SdSort; label: string }[] = [
  { v: 'book', label: 'По направлениям' },
  { v: 'name', label: 'По названию' },
  { v: 'recent', label: 'Сначала начатые' },
];
const STATUSES: { v: SdStatus; label: string }[] = [
  { v: '', label: 'Любой прогресс' },
  { v: 'new', label: 'Не начатые' },
  { v: 'started', label: 'Начатые' },
  { v: 'done', label: 'Пройденные' },
];
/** Сколько технологий видно сразу; остальные за кнопкой «ещё». */
const TECH_VISIBLE = 12;

interface CatalogToolbarProps {
  filters: SdFilters;
  onChange: (patch: Partial<SdFilters>) => void;
  onReset: () => void;
  techs: { tech: string; n: number }[];
  resultCount: number;
}

export const CatalogToolbar = ({
  filters,
  onChange,
  onReset,
  techs,
  resultCount,
}: CatalogToolbarProps) => {
  const { c } = useTokens();
  // Выбранная технология из длинного хвоста тоже должна быть видна
  const [allTech, setAllTech] = useState(
    () => techs.findIndex((t) => t.tech === filters.tech) >= TECH_VISIBLE,
  );
  const shown = allTech ? techs : techs.slice(0, TECH_VISIBLE);
  const active = Boolean(
    filters.q || filters.track || filters.tech || filters.status || filters.sort !== 'book',
  );

  return (
    <Stack spacing={1.5}>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={1.5}
        alignItems={{ xs: 'stretch', md: 'center' }}
      >
        <Box sx={{ flex: { md: '1 1 320px' }, minWidth: 0, maxWidth: { md: 460 } }}>
          <SearchInput
            value={filters.q}
            onChange={(q) => onChange({ q })}
            placeholder="Система, задача или технология"
            maxLength={80}
          />
        </Box>
        <Stack direction="row" spacing={1.5}>
          <Select
            size="small"
            value={filters.status}
            onChange={(e) => onChange({ status: e.target.value as SdStatus })}
            displayEmpty
            inputProps={{ 'aria-label': 'Прогресс' }}
            sx={{ minWidth: { xs: 0, md: 170 }, minHeight: 40, flex: { xs: 1, md: 'none' } }}
          >
            {STATUSES.map((s) => (
              <MenuItem key={s.v || 'all'} value={s.v}>
                {s.label}
              </MenuItem>
            ))}
          </Select>
          <Select
            size="small"
            value={filters.sort}
            onChange={(e) => onChange({ sort: e.target.value as SdSort })}
            inputProps={{ 'aria-label': 'Порядок' }}
            sx={{ minWidth: { xs: 0, md: 180 }, minHeight: 40, flex: { xs: 1, md: 'none' } }}
          >
            {SORTS.map((s) => (
              <MenuItem key={s.v} value={s.v}>
                {s.label}
              </MenuItem>
            ))}
          </Select>
        </Stack>
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          justifyContent={{ xs: 'space-between', md: 'flex-end' }}
          sx={{ flex: { md: 1 }, minHeight: 36 }}
        >
          <Typography variant="body2" color="text.secondary" role="status">
            {resultCount} {plural(resultCount, ['система', 'системы', 'систем'])}
          </Typography>
          {active && (
            <Button variant="text" onClick={onReset}>
              Сбросить
            </Button>
          )}
        </Stack>
      </Stack>

      <Stack
        direction="row"
        useFlexGap
        flexWrap="wrap"
        gap={0.75}
        alignItems="center"
        role="group"
        aria-label="Технология"
      >
        <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>
          Технологии
        </Typography>
        {shown.map(({ tech, n }) => {
          const on = tech === filters.tech;
          return (
            <Box
              key={tech}
              component="button"
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ tech: on ? '' : tech })}
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                height: 28,
                px: 1.1,
                font: 'inherit',
                fontSize: '0.78rem',
                cursor: 'pointer',
                borderRadius: `${radius.pill}px`,
                color: on ? c.onAccent : c.text,
                backgroundColor: on ? c.accent : alpha(c.text, 0.04),
                border: `1px solid ${on ? c.accent : c.border}`,
                '&:hover': { borderColor: on ? c.accentHover : c.borderStrong },
              }}
            >
              {tech}
              <Box component="span" sx={{ fontSize: '0.7rem', opacity: on ? 0.8 : 0.55 }}>
                {n}
              </Box>
            </Box>
          );
        })}
        {techs.length > TECH_VISIBLE && (
          <Button
            size="small"
            variant="text"
            onClick={() => setAllTech((v) => !v)}
            sx={{ minHeight: 28 }}
          >
            {allTech ? 'Свернуть' : `Ещё ${techs.length - TECH_VISIBLE}`}
          </Button>
        )}
      </Stack>
    </Stack>
  );
};
