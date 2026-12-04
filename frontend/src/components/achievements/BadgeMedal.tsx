import { useId } from 'react';
import { Box } from '@mui/material';
import { useTokens } from '../../theme/tokens';
import type { BadgeTier } from './achievements';

/** Цвета металла: верх и низ градиента, обводка. */
const METAL: Record<Exclude<BadgeTier, 'milestone'>, [string, string, string]> = {
  bronze: ['#E2A272', '#8F5530', '#F3C29B'],
  silver: ['#E6E9EF', '#8D93A0', '#FFFFFF'],
  gold: ['#FFD978', '#B7812A', '#FFF0B8'],
};

interface BadgeMedalProps {
  tier: BadgeTier;
  glyph: string;
  unlocked: boolean;
  size?: number;
}

/** Медаль-шестиугольник: металл по уровню, серая с замком, пока значок не получен. */
export const BadgeMedal = ({ tier, glyph, unlocked, size = 56 }: BadgeMedalProps) => {
  const { c } = useTokens();
  const gid = useId().replace(/:/g, '');
  const [top, bottom, rim] =
    tier === 'milestone' ? [c.accentHover, c.accent, c.accentHover] : METAL[tier];
  const fillTop = unlocked ? top : c.surface2;
  const fillBottom = unlocked ? bottom : c.surface2;
  const stroke = unlocked ? rim : c.borderStrong;
  const fontSize = glyph.length >= 4 ? 15 : glyph.length === 3 ? 17 : 21;

  return (
    <Box
      component="svg"
      viewBox="0 0 64 64"
      aria-hidden
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        display: 'block',
        filter: unlocked ? 'drop-shadow(0 4px 10px rgba(0,0,0,.35))' : 'none',
        opacity: unlocked ? 1 : 0.75,
      }}
    >
      <defs>
        <linearGradient id={`m${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={fillTop} />
          <stop offset="1" stopColor={fillBottom} />
        </linearGradient>
      </defs>
      <path d="M32 3 56 17v30L32 61 8 47V17Z" fill={`url(#m${gid})`} stroke={stroke} strokeWidth="2" />
      <path
        d="M32 10 50 20.5v23L32 54 14 43.5v-23Z"
        fill="none"
        stroke={unlocked ? 'rgba(255,255,255,.45)' : c.border}
        strokeWidth="1.25"
      />
      {unlocked ? (
        <text
          x="32"
          y="33"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fontSize}
          fontWeight={800}
          fontFamily="Inter, system-ui, sans-serif"
          fill="rgba(20,14,8,.82)"
        >
          {glyph}
        </text>
      ) : (
        <g fill="none" stroke={c.textSubtle} strokeWidth="2.4" strokeLinecap="round">
          <rect x="24" y="30" width="16" height="12" rx="2.5" fill={c.textSubtle} stroke="none" />
          <path d="M27 30v-4a5 5 0 0 1 10 0v4" />
        </g>
      )}
    </Box>
  );
};
