import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../../theme/tokens';

export const Card = ({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) => {
  const { c } = useTokens();
  return (
    <Box
      component="section"
      aria-label={title}
      sx={{
        p: { xs: 2, sm: 2.5 },
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        justifyContent="space-between"
        alignItems={{ sm: 'center' }}
        sx={{ mb: 1.5 }}
      >
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650 }}>
          {title}
        </Typography>
        {action}
      </Stack>
      {children}
    </Box>
  );
};
