import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';

interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}

export const EmptyState = ({ icon, title, description, action, compact }: EmptyStateProps) => {
  const { c } = useTokens();
  return (
    <Box
      sx={{
        textAlign: 'center',
        py: compact ? 5 : { xs: 7, md: 10 },
        px: 3,
        border: `1px dashed ${c.border}`,
        borderRadius: `${radius.lg}px`,
      }}
    >
      {icon && (
        <Box
          sx={{
            width: 44,
            height: 44,
            mx: 'auto',
            mb: 2,
            display: 'grid',
            placeItems: 'center',
            borderRadius: `${radius.md}px`,
            border: `1px solid ${c.border}`,
            backgroundColor: c.surface2,
            color: c.textMuted,
            '& svg': { fontSize: 22 },
          }}
        >
          {icon}
        </Box>
      )}
      <Typography variant="h6">{title}</Typography>
      {description && (
        <Typography color="text.secondary" sx={{ mt: 0.75, maxWidth: 420, mx: 'auto' }}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ mt: 3 }}>{action}</Box>}
    </Box>
  );
};
