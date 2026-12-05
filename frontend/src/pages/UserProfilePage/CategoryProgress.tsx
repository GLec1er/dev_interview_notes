import { useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Link, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import { useTokens } from '../../theme/tokens';
import { ProfileCard } from './common';
import type { CategoryStat } from './common';
import { categoryReadiness as readiness, sortCategories, topicTouched as touched } from './activity';
import type { TopicSort as Sort } from './activity';

const SORT_KEY = 'profile:topics-sort';

const readSort = (): Sort => {
  try {
    const v = window.localStorage.getItem(SORT_KEY);
    return v === 'strong' || v === 'name' ? v : 'weak';
  } catch {
    return 'weak';
  }
};

export const CategoryProgress = ({ items }: { items: CategoryStat[] }) => {
  const { c } = useTokens();
  const [sort, setSort] = useState<Sort>(readSort);
  const sorted = useMemo(() => sortCategories(items, sort), [items, sort]);
  const started = items.filter(touched).length;

  const changeSort = (_: unknown, value: Sort | null) => {
    if (!value) return;
    setSort(value);
    try {
      window.localStorage.setItem(SORT_KEY, value);
    } catch {
      /* приватный режим — просто не запомним */
    }
  };

  return (
    <ProfileCard
      title={
        <>
          Готовность по темам{' '}
          <Typography component="span" variant="body2" color="text.secondary" sx={{ fontWeight: 400 }}>
            · начато {started} из {items.length}
          </Typography>
        </>
      }
      action={
        <ToggleButtonGroup size="small" exclusive value={sort} onChange={changeSort} aria-label="Сортировка тем">
          <ToggleButton value="weak" sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
            Слабые
          </ToggleButton>
          <ToggleButton value="strong" sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
            Сильные
          </ToggleButton>
          <ToggleButton value="name" sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
            А–Я
          </ToggleButton>
        </ToggleButtonGroup>
      }
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' },
          columnGap: 4,
          rowGap: 2.25,
        }}
      >
        {sorted.map((cat) => {
          const total = cat.total_count;
          const parts = [
            { label: 'Прошёл', value: cat.completed_count, color: c.success },
            { label: 'Частично', value: cat.partial_count ?? 0, color: c.warning },
            { label: 'Не прошёл', value: cat.failed_count ?? 0, color: c.danger },
          ];
          const pct = Math.round(readiness(cat));
          const name = cat.category_slug ? (
            <Link component={RouterLink} to={`/questions?category=${encodeURIComponent(cat.category_slug)}`} underline="hover" color="inherit">
              {cat.category_name}
            </Link>
          ) : (
            cat.category_name
          );
          return (
            <Box key={cat.category_id} sx={{ minWidth: 0 }}>
              <Stack direction="row" alignItems="baseline" spacing={1} sx={{ mb: 0.75 }}>
                <Typography variant="body2" sx={{ fontWeight: 500, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {name}
                </Typography>
                <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 600, color: pct > 0 ? c.text : c.textSubtle }}>
                  {pct}%
                </Typography>
              </Stack>
              <Tooltip
                disableInteractive
                title={`${parts.map((p) => `${p.label}: ${p.value}`).join(' · ')} · всего ${total}`}
              >
                <Box
                  role="img"
                  aria-label={`${cat.category_name}: готовность ${pct}%, знаю ${cat.completed_count} из ${total}`}
                  sx={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', bgcolor: c.surface2 }}
                >
                  {parts.map((p) => (p.value > 0 ? <Box key={p.label} sx={{ width: `${(p.value / Math.max(total, 1)) * 100}%`, bgcolor: p.color }} /> : null))}
                </Box>
              </Tooltip>
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5, fontVariantNumeric: 'tabular-nums' }}>
                знаю {cat.completed_count} из {total}
                {(cat.due_count ?? 0) > 0 && (
                  <Box component="span" sx={{ color: c.accent, fontWeight: 600 }}>
                    {' '}· повторить {cat.due_count}
                  </Box>
                )}
              </Typography>
            </Box>
          );
        })}
      </Box>
    </ProfileCard>
  );
};
