import { Box } from '@mui/material';
import { useScoreColors } from './score';

/** Оценка ИИ «7/10» в цвете уровня. */
export const ScoreBadge = ({ score, size = 'md' }: { score: number; size?: 'sm' | 'md' }) => {
  const colors = useScoreColors()(score);
  const big = size === 'md';
  return (
    <Box
      component="span"
      aria-label={`Оценка ${score} из 10`}
      sx={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 0.25,
        px: big ? 1.25 : 0.75,
        py: big ? 0.5 : 0.125,
        borderRadius: '8px',
        color: colors.fg,
        backgroundColor: colors.bg,
        fontWeight: 700,
        fontVariantNumeric: 'tabular-nums',
        fontSize: big ? '1.5rem' : '0.8125rem',
        lineHeight: 1.1,
        flexShrink: 0,
      }}
    >
      {score}
      <Box component="span" sx={{ fontSize: big ? '0.875rem' : '0.6875rem', opacity: 0.75 }}>
        /10
      </Box>
    </Box>
  );
};
