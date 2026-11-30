import { Box, LinearProgress, Stack, Typography } from '@mui/material';
import { useTokens } from '../../theme/tokens';
import { ProfileCard } from './common';
import type { CategoryStat } from './common';

export const CategoryProgress = ({ items }: { items: CategoryStat[] }) => {
  const { c } = useTokens();

  return (
    <ProfileCard title="Прогресс по темам">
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
                {category.completed_count} из {category.total_count} · {category.percentage.toFixed(0)}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={Math.min(category.percentage, 100)}
              aria-label={`${category.category_name}: ${category.completed_count} из ${category.total_count}`}
              sx={{ height: 4, backgroundColor: c.surface2, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
            />
          </Box>
        ))}
      </Box>
    </ProfileCard>
  );
};
