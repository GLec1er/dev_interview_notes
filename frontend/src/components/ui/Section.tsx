import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';

interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
  id?: string;
}

export const Section = ({ title, description, action, eyebrow, children, sx, id }: SectionProps) => (
  <Box component="section" id={id} sx={[{ py: { xs: 5, md: 8 } }, ...(Array.isArray(sx) ? sx : [sx])]}>
    {(title || action) && (
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
        justifyContent="space-between"
        sx={{ mb: { xs: 3, md: 4 } }}
      >
        <Box sx={{ minWidth: 0 }}>
          {eyebrow && (
            <Typography variant="overline" color="primary" component="div" sx={{ mb: 1 }}>
              {eyebrow}
            </Typography>
          )}
          {title && (
            <Typography variant="h2" component="h2">
              {title}
            </Typography>
          )}
          {description && (
            <Typography color="text.secondary" sx={{ mt: 1.5, maxWidth: 600 }}>
              {description}
            </Typography>
          )}
        </Box>
        {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
      </Stack>
    )}
    {children}
  </Box>
);
