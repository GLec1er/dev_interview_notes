import { Box, LinearProgress, Tooltip, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { BadgeMedal } from './BadgeMedal';
import { TIER_LABEL } from './achievements';
import type { Badge } from './achievements';

/** Плитка значка: медаль, название, условие и прогресс до получения. */
export const BadgeTile = ({ badge, showGroup = false }: { badge: Badge; showGroup?: boolean }) => {
  const { c } = useTokens();
  const percent = badge.target > 0 ? Math.min(100, (badge.progress / badge.target) * 100) : 0;
  return (
    <Box
      role="listitem"
      aria-label={`${badge.title}: ${badge.unlocked ? 'получен' : `${badge.progress} из ${badge.target}`}`}
      sx={{
        display: 'flex',
        gap: 1.5,
        alignItems: 'center',
        p: 1.5,
        minWidth: 0,
        border: `1px solid ${badge.unlocked ? c.accentBorder : c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: badge.unlocked ? c.accentSoft : c.surface,
      }}
    >
      <BadgeMedal tier={badge.tier} glyph={badge.glyph} unlocked={badge.unlocked} size={48} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        {showGroup && (
          <Typography variant="caption" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
            {badge.group}
          </Typography>
        )}
        <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere', lineHeight: 1.3 }}>
          {badge.title}
        </Typography>
        <Typography variant="caption" sx={{ display: 'block', color: c.textMuted, lineHeight: 1.35, mt: 0.25 }}>
          {badge.description}
        </Typography>
        {badge.unlocked ? (
          <Typography variant="caption" sx={{ display: 'block', color: c.success, fontWeight: 600, mt: 0.5 }}>
            Получен · {TIER_LABEL[badge.tier]}
          </Typography>
        ) : (
          <Tooltip title={`${badge.progress} из ${badge.target}`} placement="bottom-start">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.75 }}>
              <LinearProgress
                variant="determinate"
                value={percent}
                aria-hidden
                sx={{ flex: 1, height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
              />
              <Typography variant="caption" sx={{ color: c.textSubtle, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                {badge.progress}/{badge.target}
              </Typography>
            </Box>
          </Tooltip>
        )}
      </Box>
    </Box>
  );
};

/** Сетка значков. */
export const BadgeGrid = ({ badges, showGroup = false }: { badges: Badge[]; showGroup?: boolean }) => (
  <Box
    role="list"
    sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))' }}
  >
    {badges.map((badge) => (
      <BadgeTile key={badge.id} badge={badge} showGroup={showGroup} />
    ))}
  </Box>
);
