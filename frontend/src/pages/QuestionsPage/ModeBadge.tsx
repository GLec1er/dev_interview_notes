import { Box, alpha } from '@mui/material';
import { useTokens } from '../../theme/tokens';
import type { ListMode } from './listMode';

/** Бейдж режима в шапке списка; при смене режима «выпрыгивает». */
export const ModeBadge = ({ mode }: { mode: ListMode }) => {
  const { c } = useTokens();
  const color = mode.color(c);
  return (
    <Box
      title={mode.hint}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.6,
        pl: 0.75,
        pr: 1.1,
        height: 26,
        borderRadius: 99,
        fontSize: '.75rem',
        fontWeight: 700,
        color,
        bgcolor: alpha(color, 0.12),
        border: `1px solid ${alpha(color, 0.4)}`,
        whiteSpace: 'nowrap',
        '@media (prefers-reduced-motion: no-preference)': { animation: 'mode-pop .45s cubic-bezier(.3,1.6,.5,1)' },
        '@keyframes mode-pop': {
          '0%': { transform: 'scale(.6)', opacity: 0 },
          '100%': { transform: 'none', opacity: 1 },
        },
      }}
    >
      <mode.Icon sx={{ fontSize: 16 }} />
      {mode.title}
    </Box>
  );
};
