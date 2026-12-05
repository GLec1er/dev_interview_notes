import { Box, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useTokens } from '../../theme/tokens';

/**
 * Знак InterviewBox: изометрический «бокс», на гранях — приглашение терминала `>_`.
 * Та же картинка лежит в public/favicon.svg. Курсор мигает, когда на логотип наводят.
 */
export const LogoMark = ({ size = 26 }: { size?: number }) => (
  <Box
    component="svg"
    viewBox="0 0 32 32"
    width={size}
    height={size}
    aria-hidden
    sx={{
      flexShrink: 0, display: 'block', overflow: 'visible',
      '@keyframes ibCaret': { '0%, 49%': { opacity: 1 }, '50%, 100%': { opacity: 0 } },
    }}
  >
    <path fill="#F1BD96" d="M16 2.5 28.5 9.25 16 16 3.5 9.25z" />
    <path fill="#B8572C" d="M3.5 9.25 16 16v13.5L3.5 22.75z" />
    <path fill="#7A3418" d="M28.5 9.25 16 16v13.5l12.5-6.75z" />
    <g fill="none" stroke="#FFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.6 13.9 11 19.8 6.6 20.9" />
      <path className="ib-caret" d="M19.5 24.1 24.5 21.4" />
    </g>
  </Box>
);

/** Название: «Interview» цветом текста, «Box» — акцентом, как грани знака. */
export const Wordmark = ({ fontSize = '1.02rem', boxColor }: { fontSize?: string; boxColor?: string }) => {
  const { c } = useTokens();
  return (
    <Typography component="span" sx={{ fontWeight: 750, fontSize, letterSpacing: '-0.035em', lineHeight: 1, whiteSpace: 'nowrap' }}>
      Interview
      <Box component="span" sx={{ color: boxColor ?? c.accent }}>
        Box
      </Box>
    </Typography>
  );
};

export const Logo = ({ to = '/', compact = false }: { to?: string; compact?: boolean }) => (
  <Box
    component={RouterLink}
    to={to}
    aria-label="InterviewBox — на главную"
    sx={{
      display: 'inline-flex', alignItems: 'center', gap: 1, color: 'text.primary', textDecoration: 'none', flexShrink: 0,
      borderRadius: '8px',
      '& svg': { transition: 'transform .25s cubic-bezier(.3,1.6,.5,1)' },
      '&:hover svg': { transform: 'translateY(-1px) rotate(-4deg)' },
      '&:hover .ib-caret': { animation: 'ibCaret 1s steps(1) infinite' },
      '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 4 },
      '@media (prefers-reduced-motion: reduce)': { '& svg': { transition: 'none' }, '&:hover svg': { transform: 'none' }, '&:hover .ib-caret': { animation: 'none' } },
    }}
  >
    <LogoMark />
    {!compact && <Wordmark />}
  </Box>
);
