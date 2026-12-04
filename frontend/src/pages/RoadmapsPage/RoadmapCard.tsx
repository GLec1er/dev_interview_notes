import { Link as RouterLink } from 'react-router-dom';
import { Box, Chip, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import type { RoadmapListResponse } from '../../services/roadmapService';
import { Seal } from '../../components/achievements/InkStamp';
import { VISA_INK } from '../../components/achievements/passport';
import type { Badge } from '../../components/achievements/achievements';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { RoadmapCover } from './RoadmapCover';

interface RoadmapCardProps {
  roadmap: RoadmapListResponse;
  /** Прогресс и ранги: null, пока детали роадмапа не загружены. */
  done: number | null;
  total: number | null;
  ranks: Badge[];
}

export const RoadmapCard = ({ roadmap, done, total, ranks }: RoadmapCardProps) => {
  const { c, shadow } = useTokens();
  const stepCount = roadmap.steps_count;
  const meta = [
    stepCount != null ? `${stepCount} ${plural(stepCount, ['шаг', 'шага', 'шагов'])}` : null,
    roadmap.questions_count != null ? `${roadmap.questions_count} ${plural(roadmap.questions_count, ['вопрос', 'вопроса', 'вопросов'])}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const percent = done != null && total ? Math.round((done / total) * 100) : 0;
  const status = done == null || !total ? null : done >= total ? 'Пройден' : done > 0 ? `${percent}%` : 'Не начат';

  return (
    <Box
      component={RouterLink}
      to={`/roadmap/${roadmap.slug}`}
      data-roadmap-slug={roadmap.slug}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        p: 2.5,
        color: 'inherit',
        textDecoration: 'none',
        borderRadius: `${radius.lg}px`,
        border: `1px solid ${c.border}`,
        backgroundColor: c.surface,
        transition: 'border-color .15s ease, transform .15s ease',
        '&:hover': { borderColor: c.borderStrong, transform: 'translateY(-2px)' },
        '&:focus-visible': { outline: 'none', boxShadow: shadow.focus },
      }}
    >
      <Box sx={{ position: 'relative', mb: 2 }}>
        <RoadmapCover slug={roadmap.slug} title={roadmap.title} sx={{ aspectRatio: '16 / 7', width: '100%' }} />
        {status && (
          <Chip
            size="small"
            label={status}
            sx={{
              position: 'absolute',
              top: 10,
              right: 10,
              fontWeight: 600,
              backgroundColor: done && total && done >= total ? c.success : c.surface,
              color: done && total && done >= total ? c.bg : c.text,
              border: `1px solid ${c.border}`,
            }}
          />
        )}
      </Box>

      <Typography variant="h6" component="h3" sx={{ overflowWrap: 'anywhere', lineHeight: 1.35 }}>
        {roadmap.title}
      </Typography>
      <Typography variant="caption" sx={{ display: 'block', mt: 0.25, color: c.textMuted, overflowWrap: 'anywhere' }}>
        {roadmap.profession}
      </Typography>

      {roadmap.description && (
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ mt: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}
        >
          {roadmap.description}
        </Typography>
      )}

      <Box sx={{ mt: 'auto', pt: 2 }}>
        {done != null && total ? (
          <LinearProgress
            variant="determinate"
            value={percent}
            aria-label={`Прогресс роадмапа: ${done} из ${total}`}
            sx={{ mb: 1.25, height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.success } }}
          />
        ) : null}
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Typography variant="caption" sx={{ color: c.textMuted }}>
            {meta}
            {done != null && total ? ` · ${done}/${total}` : ''}
          </Typography>
          {ranks.length > 0 && (
            <Stack direction="row" spacing={0.5} aria-label="Визы рангов роадмапа" sx={{ color: c.textSubtle }}>
              {ranks.map((rank) => (
                <Tooltip key={rank.id} title={`${rank.title}${rank.unlocked ? ' · получен' : ` · ${rank.progress}/${rank.target}`}`}>
                  <Box>
                    <Seal ink={VISA_INK[rank.tier as keyof typeof VISA_INK]} glyph={rank.glyph} unlocked={rank.unlocked} size={28} />
                  </Box>
                </Tooltip>
              ))}
            </Stack>
          )}
          {!roadmap.is_active && <Chip size="small" label="Неактивна" />}
        </Stack>
      </Box>
    </Box>
  );
};
