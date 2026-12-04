import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { useTokens } from '../../theme/tokens';
import { ProfileCard } from './common';
import type { CategoryStat } from './common';

export const CategoryProgress = ({ items }: { items: CategoryStat[] }) => {
  const { c } = useTokens();

  return (
    <ProfileCard title="Готовность по темам">
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
          columnGap: 4,
          rowGap: 2,
        }}
      >
        {items.map((category) => (
          <Box key={category.category_id} sx={{ minWidth: 0 }}>
            <Stack direction="row" alignItems="baseline" spacing={1} sx={{ mb: 0.75 }}>
              <Typography variant="body2" sx={{ fontWeight: 500, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {category.category_name}
              </Typography>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
              >
                {(category.due_count ?? 0) > 0 && (
                  <Box component="span" sx={{ color: c.accent, fontWeight: 600 }}>
                    повторить {category.due_count} ·{' '}
                  </Box>
                )}
                знаю {category.completed_count} из {category.total_count} · {Math.round(category.readiness ?? 0)}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={Math.min(category.readiness ?? 0, 100)}
              aria-label={`${category.category_name}: готовность ${Math.round(category.readiness ?? 0)}%, знаю ${category.completed_count} из ${category.total_count}`}
              sx={{ height: 4, backgroundColor: c.surface2, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
            />
          </Box>
        ))}
      </Box>
    </ProfileCard>
  );
};
