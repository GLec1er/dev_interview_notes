import { Box, ButtonBase, Chip, CircularProgress, LinearProgress, Stack, Typography } from '@mui/material';
import type { RoadmapListResponse } from '../../services/roadmapService';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { RoadmapProgress } from './roadmapUtils';

interface RoadmapCardProps {
  roadmap: RoadmapListResponse;
  selected: boolean;
  loading: boolean;
  /** Прогресс известен только для роадмапов, открытых на этой странице. */
  progress: RoadmapProgress | null;
  stepsCount: number | null;
  onSelect: (slug: string) => void;
}

export const RoadmapCard = ({ roadmap, selected, loading, progress, stepsCount, onSelect }: RoadmapCardProps) => {
  const { c, shadow } = useTokens();
  const initial = roadmap.title.trim().charAt(0).toUpperCase() || '?';
  const meta = [
    `${roadmap.items_count} ${plural(roadmap.items_count, ['вопрос', 'вопроса', 'вопросов'])}`,
    stepsCount !== null ? `${stepsCount} ${plural(stepsCount, ['шаг', 'шага', 'шагов'])}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ButtonBase
      component="div"
      onClick={() => onSelect(roadmap.slug)}
      aria-pressed={selected}
      aria-busy={loading}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        width: '100%',
        height: '100%',
        p: 2.5,
        textAlign: 'left',
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${selected ? c.accent : c.border}`,
        backgroundColor: c.surface,
        transition: 'border-color 0.15s ease',
        '&:hover': { borderColor: selected ? c.accent : c.borderStrong },
        '&.Mui-focusVisible': { boxShadow: shadow.focus },
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Box
          aria-hidden
          sx={{
            width: 36,
            height: 36,
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            borderRadius: `${radius.md}px`,
            border: `1px solid ${selected ? c.accentBorder : c.border}`,
            backgroundColor: selected ? c.accentSoft : c.surface2,
            color: c.accent,
            fontWeight: 600,
            fontSize: '0.9375rem',
          }}
        >
          {initial}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h6" component="h3" sx={{ overflowWrap: 'anywhere', lineHeight: 1.35 }}>
            {roadmap.title}
          </Typography>
          <Typography variant="caption" sx={{ display: 'block', mt: 0.25, color: c.textMuted, overflowWrap: 'anywhere' }}>
            {roadmap.profession}
          </Typography>
        </Box>
        {loading && <CircularProgress size={16} sx={{ color: c.textMuted, mt: 0.5, flexShrink: 0 }} />}
      </Stack>

      {roadmap.description && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            mt: 1.5,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            overflowWrap: 'anywhere',
          }}
        >
          {roadmap.description}
        </Typography>
      )}

      <Box sx={{ mt: 'auto', pt: 2 }}>
        {progress && progress.total > 0 && (
          <LinearProgress
            variant="determinate"
            value={progress.percent}
            aria-label="Прогресс роадмапа"
            sx={{ mb: 1.25, height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.success } }}
          />
        )}
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Typography variant="caption" sx={{ color: c.textMuted }}>
            {meta}
          </Typography>
          {progress && progress.total > 0 ? (
            <Typography variant="caption" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
              {progress.completed}/{progress.total}
            </Typography>
          ) : (
            !roadmap.is_active && <Chip size="small" label="Неактивна" />
          )}
        </Stack>
      </Box>
    </ButtonBase>
  );
};
