import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';

interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  color?: string;
}

export const StatCard = ({ label, value, hint, icon, color }: StatCardProps) => {
  const { c } = useTokens();
  return (
    <Box
      sx={{
        p: 2.5,
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        height: '100%',
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
        {icon && <Box sx={{ color: color ?? c.textSubtle, display: 'flex', '& svg': { fontSize: 18 } }}>{icon}</Box>}
      </Stack>
      <Typography sx={{ mt: 1, fontSize: '1.75rem', fontWeight: 650, letterSpacing: '-0.03em', lineHeight: 1.2, color: color ?? 'text.primary' }}>
        {value}
      </Typography>
      {hint && (
        <Typography variant="caption" component="div" sx={{ mt: 0.5 }}>
          {hint}
        </Typography>
      )}
    </Box>
  );
};
