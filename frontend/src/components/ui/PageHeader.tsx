import type { ReactNode } from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { ArrowBack } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';

interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Ссылка «назад» над заголовком. */
  back?: { to: string; label: string };
  eyebrow?: ReactNode;
  children?: ReactNode;
}

export const PageHeader = ({ title, description, actions, back, eyebrow, children }: PageHeaderProps) => (
  <Box sx={{ pt: { xs: 3, md: 5 }, pb: { xs: 2.5, md: 3 } }}>
    {back && (
      <Box
        component={RouterLink}
        to={back.to}
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.75,
          mb: 2,
          color: 'text.secondary',
          fontSize: '0.8125rem',
          textDecoration: 'none',
          '&:hover': { color: 'text.primary' },
        }}
      >
        <ArrowBack sx={{ fontSize: 16 }} />
        {back.label}
      </Box>
    )}
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={2}
      alignItems={{ xs: 'stretch', sm: 'flex-end' }}
      justifyContent="space-between"
    >
      <Box sx={{ minWidth: 0 }}>
        {eyebrow && (
          <Typography variant="overline" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
            {eyebrow}
          </Typography>
        )}
        <Typography variant="h3" component="h1" sx={{ overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
        {description && (
          <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 640 }}>
            {description}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 1 }}>
          {actions}
        </Stack>
      )}
    </Stack>
    {children && <Box sx={{ mt: 3 }}>{children}</Box>}
  </Box>
);
