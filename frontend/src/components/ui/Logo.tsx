import { Box, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';

export const LogoMark = ({ size = 24 }: { size?: number }) => (
  <Box
    component="img" decoding="async"
    src="/favicon.svg?v=3"
    alt=""
    width={size}
    height={size}
    sx={{ flexShrink: 0, display: 'block' }}
  />
);

export const Logo = ({ to = '/', compact = false }: { to?: string; compact?: boolean }) => (
  <Box
    component={RouterLink}
    to={to}
    aria-label="InterviewBox — на главную"
    sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, color: 'text.primary', textDecoration: 'none', flexShrink: 0 }}
  >
    <LogoMark />
    {!compact && (
      <Typography component="span" sx={{ fontWeight: 650, fontSize: '0.98rem', letterSpacing: '-0.02em' }}>
        InterviewBox
      </Typography>
    )}
  </Box>
);
