import { Box, ButtonBase, Chip, CircularProgress, LinearProgress, Stack, Typography } from '@mui/material';
import pythonCover from '../../assets/roadmaps/python.webp';
import sqlCover from '../../assets/roadmaps/sql.webp';
import algorithmsCover from '../../assets/roadmaps/algorithms.webp';
import pythonLogo from '../../assets/roadmaps/python.png';
import type { RoadmapListResponse } from '../../services/roadmapService';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { RoadmapProgress } from './roadmapUtils';

const roadmapCovers: Record<string, string> = {
  python: pythonCover,
  sql: sqlCover,
  algorithms: algorithmsCover,
};

interface RoadmapCardProps {
  roadmap: RoadmapListResponse;
  selected: boolean;
  loading: boolean;
  /** Прогресс известен только для роадмапов, открытых на этой странице. */
  progress: RoadmapProgress | null;
  stepsCount: number | null;
  onSelect: (slug: string, opener: HTMLElement) => void;
}

export const RoadmapCard = ({ roadmap, selected, loading, progress, stepsCount, onSelect }: RoadmapCardProps) => {
  const { c, shadow } = useTokens();
  const initial = roadmap.title.trim().charAt(0).toUpperCase() || '?';
  const stepCount = stepsCount ?? roadmap.steps_count;
  const meta = [
    stepCount != null ? `${stepCount} ${plural(stepCount, ['шаг', 'шага', 'шагов'])}` : null,
    roadmap.questions_count != null ? `${roadmap.questions_count} ${plural(roadmap.questions_count, ['вопрос', 'вопроса', 'вопросов'])}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <ButtonBase
      component="div"
      data-roadmap-slug={roadmap.slug}
      onClick={(event) => onSelect(roadmap.slug, event.currentTarget)}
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
      <Box
        aria-hidden
        sx={{
          position: 'relative', overflow: 'hidden', aspectRatio: '16 / 7', width: '100%', mb: 2,
          borderRadius: `${radius.md}px`, display: 'grid', placeItems: 'center', isolation: 'isolate',
          color: '#fff',
          background: roadmap.slug === 'python'
            ? 'linear-gradient(120deg, #3f2a1e, #794829 58%, #d29a52)'
            : roadmap.slug === 'sql'
              ? 'linear-gradient(120deg, #304a37, #51604b 58%, #a5b78c)'
              : roadmap.slug === 'algorithms'
                ? 'linear-gradient(120deg, #332a25, #715543 58%, #c0845d)'
                : `linear-gradient(120deg, ${c.inverse}, ${c.accent})`,
          '&::before': { content: '""', position: 'absolute', width: '48%', aspectRatio: '1', border: '1px solid rgba(255,255,255,.28)', borderRadius: '50%', right: '-4%', top: '-55%' },
          '&::after': { content: '""', position: 'absolute', width: '32%', aspectRatio: '1', border: '1px solid rgba(255,255,255,.25)', borderRadius: '50%', left: '12%', bottom: '-55%' },
        }}
      >
        {roadmapCovers[roadmap.slug] && <Box component="img" loading="lazy" decoding="async" src={roadmapCovers[roadmap.slug]} alt="" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: roadmap.slug === 'sql' ? 'grayscale(1) sepia(0.6) hue-rotate(58deg)' : 'grayscale(1) sepia(0.8)', zIndex: 0 }} />}
        {!roadmapCovers[roadmap.slug] && <Box sx={{ position: 'relative', zIndex: 1, fontSize: { xs: 28, sm: 34 }, opacity: 0.94 }}>{initial}</Box>}
        {roadmap.slug === 'python' && <Box component="img" loading="lazy" decoding="async" src={pythonLogo} alt="" width={76} height={88} sx={{ position: 'relative', zIndex: 1, width: 76, height: 88, objectFit: 'contain', filter: 'drop-shadow(0 3px 8px rgba(0,0,0,.4))' }} />}
      </Box>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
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
