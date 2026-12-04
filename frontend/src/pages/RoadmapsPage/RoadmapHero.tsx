import { Box, Button, LinearProgress, Stack, Typography } from '@mui/material';
import { ArrowForward as ArrowForwardIcon, RecordVoiceOverOutlined as InterviewIcon } from '@mui/icons-material';
import type { RoadmapDetail } from '../../services/roadmapService';
import { Seal } from '../../components/achievements/InkStamp';
import { VISA_INK } from '../../components/achievements/passport';
import { rankStatus } from '../../components/achievements/achievements';
import type { Badge } from '../../components/achievements/achievements';
import { radius, useTokens } from '../../theme/tokens';
import { DIFFICULTY_LABELS, plural } from '../../utils/difficulty';
import { RoadmapCover } from './RoadmapCover';
import { findNextItem, getDifficultyBreakdown, getProgress } from './roadmapUtils';
import type { RoadmapStep } from './roadmapUtils';

const Ring = ({ percent, size = 128 }: { percent: number; size?: number }) => {
  const { c } = useTokens();
  const r = 52;
  const len = 2 * Math.PI * r;
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <Box component="svg" viewBox="0 0 120 120" aria-hidden sx={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
        <circle cx="60" cy="60" r={r} fill="none" stroke={c.track} strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={c.success}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(len * percent) / 100} ${len}`}
          style={{ transition: 'stroke-dasharray .6s ease' }}
        />
      </Box>
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <Box>
          <Typography sx={{ fontSize: '1.75rem', fontWeight: 800, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
            {percent}%
          </Typography>
          <Typography variant="caption" sx={{ color: c.textMuted }}>
            пройдено
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

interface RoadmapHeroProps {
  roadmap: RoadmapDetail;
  steps: RoadmapStep[];
  badges: Badge[];
  onInterview: (stepId: string) => void;
  onOpenQuestion: (questionId: string) => void;
}

/** Шапка роадмапа: прогресс, ранг и что делать дальше. */
export const RoadmapHero = ({ roadmap, steps, badges, onInterview, onOpenQuestion }: RoadmapHeroProps) => {
  const { c, difficulty } = useTokens();
  const progress = getProgress(roadmap.items);
  const breakdown = getDifficultyBreakdown(roadmap.items);
  const nextItem = findNextItem(roadmap.items);
  const current = steps.find((s) => s.status === 'current');
  const currentIndex = current ? steps.indexOf(current) : -1;
  const allDone = progress.total > 0 && progress.completed === progress.total;
  const { current: rank, next, left } = rankStatus(badges);
  const shownRank = rank ?? badges.find((b) => b.tier === 'bronze') ?? null;

  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.xl}px`,
        backgroundColor: c.surface,
      }}
    >
      <RoadmapCover
        slug={roadmap.slug}
        title={roadmap.title}
        logo={false}
        sx={{
          position: 'absolute',
          inset: 0,
          left: { xs: 0, md: '45%' },
          borderRadius: 0,
          opacity: { xs: 0.18, md: 0.5 },
          maskImage: { xs: 'none', md: 'linear-gradient(90deg, transparent, #000 55%)' },
        }}
      />
      <Box
        sx={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) auto' },
          gap: { xs: 3, md: 4 },
          p: { xs: 2.5, sm: 3.5 },
          alignItems: 'center',
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="overline" component="div" sx={{ color: c.accent }}>
            {roadmap.profession}
          </Typography>
          <Typography variant="h3" component="h1" sx={{ overflowWrap: 'anywhere', lineHeight: 1.15 }}>
            {roadmap.title}
          </Typography>
          {roadmap.description && (
            <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 620, overflowWrap: 'anywhere' }}>
              {roadmap.description}
            </Typography>
          )}

          <Stack direction="row" sx={{ mt: 2.5, flexWrap: 'wrap', columnGap: 3, rowGap: 1.5 }}>
            {breakdown.map((entry) => (
              <Box key={entry.difficulty} sx={{ width: 132 }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                  <Typography variant="caption" sx={{ color: difficulty[entry.difficulty].fg, fontWeight: 600 }}>
                    {DIFFICULTY_LABELS[entry.difficulty]}
                  </Typography>
                  <Typography variant="caption" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                    {entry.completed}/{entry.total}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={entry.total ? (entry.completed / entry.total) * 100 : 0}
                  aria-label={`${DIFFICULTY_LABELS[entry.difficulty]}: ${entry.completed} из ${entry.total}`}
                  sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: difficulty[entry.difficulty].fg } }}
                />
              </Box>
            ))}
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 3 }} alignItems={{ sm: 'center' }}>
            {current && (
              <Button variant="contained" size="large" startIcon={<InterviewIcon />} onClick={() => onInterview(current.id)}>
                {progress.completed === 0 ? 'Начать с Битом' : `Пройти шаг ${currentIndex + 1} с Битом`}
              </Button>
            )}
            {nextItem && (
              <Button variant="outlined" size="large" endIcon={<ArrowForwardIcon />} onClick={() => onOpenQuestion(nextItem.id)}>
                Читать следующий вопрос
              </Button>
            )}
            {allDone && (
              <Typography sx={{ color: c.success, fontWeight: 600 }}>Маршрут пройден целиком. Красота!</Typography>
            )}
          </Stack>
        </Box>

        <Stack
          direction={{ xs: 'column', sm: 'row', md: 'column' }}
          spacing={2.5}
          alignItems="center"
          sx={{
            p: 2.5,
            borderRadius: `${radius.lg}px`,
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            minWidth: { md: 240 },
          }}
        >
          <Ring percent={progress.percent} />
          <Box sx={{ minWidth: 0, textAlign: { xs: 'center', sm: 'left', md: 'center' } }}>
            <Typography variant="caption" sx={{ color: c.textMuted }}>
              {progress.completed} из {progress.total} {plural(progress.total, ['вопроса', 'вопросов', 'вопросов'])} ·{' '}
              {steps.length} {plural(steps.length, ['шаг', 'шага', 'шагов'])}
            </Typography>
            {shownRank && (
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mt: 1.5, justifyContent: { xs: 'center', sm: 'flex-start', md: 'center' } }}>
                <Box sx={{ color: c.textSubtle }}>
                  <Seal ink={VISA_INK[shownRank.tier as keyof typeof VISA_INK]} glyph={shownRank.glyph} unlocked={Boolean(rank)} size={44} />
                </Box>
                <Box sx={{ textAlign: 'left', minWidth: 0 }}>
                  <Typography variant="caption" sx={{ display: 'block', color: c.textSubtle, lineHeight: 1.2 }}>
                    {rank ? 'Ваша виза' : 'Первая виза'}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'break-word' }}>
                    {shownRank.title}
                  </Typography>
                </Box>
              </Stack>
            )}
            {next && (
              <Typography variant="caption" sx={{ display: 'block', mt: 1, mx: { xs: 'auto', sm: 0, md: 'auto' }, color: c.textMuted, maxWidth: 220 }}>
                До «{next.title}» — {left} {plural(left, ['вопрос', 'вопроса', 'вопросов'])}
              </Typography>
            )}
          </Box>
        </Stack>
      </Box>
    </Box>
  );
};
