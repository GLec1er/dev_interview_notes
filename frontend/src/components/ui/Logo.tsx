import { useId } from 'react';
import { Box, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useTokens } from '../../theme/tokens';

export const LogoMark = ({ size = 24 }: { size?: number }) => {
  const id = useId();
  const { c } = useTokens();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0, display: 'block' }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={c.accent} />
          <stop offset="1" stopColor="#C4B5FD" />
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="6" fill={`url(#${id})`} />
      <path d="M7 8.5l3.5 3.5L7 15.5" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12.5 15.5H17" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
};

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
