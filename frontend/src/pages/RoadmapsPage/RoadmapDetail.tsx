import { Box, Button, FormControl, InputLabel, LinearProgress, MenuItem, Select, Stack, Typography } from '@mui/material';
import { PlayArrow as PlayArrowIcon, QuizOutlined as QuizIcon } from '@mui/icons-material';
import type { RoadmapDetail as RoadmapDetailData } from '../../services/roadmapService';
import { DifficultyChip, EmptyState } from '../../components/ui';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { TimelineStep } from './TimelineStep';
import { findNextItem, getDifficultyBreakdown, getProgress } from './roadmapUtils';
import type { RoadmapStep } from './roadmapUtils';

interface RoadmapDetailProps {
  roadmap: RoadmapDetailData;
  steps: RoadmapStep[];
  expandedSteps: Set<string>;
  pendingItems: Set<string>;
  onToggleStep: (stepId: string) => void;
  onToggleCompletion: (itemId: string, completed: boolean) => void;
  onItemClick: (questionId: string) => void;
  onClose: () => void;
}

export const RoadmapDetail = ({
  roadmap,
  steps,
  expandedSteps,
  pendingItems,
  onToggleStep,
  onToggleCompletion,
  onItemClick,
  onClose,
}: RoadmapDetailProps) => {
  const { c } = useTokens();
  const progress = getProgress(roadmap.items);
  const breakdown = getDifficultyBreakdown(roadmap.items);
  const nextItem = findNextItem(roadmap.items);
  const remaining = progress.total - progress.completed;
  const allDone = progress.completed === progress.total;

  return (
    <Box component="section" aria-label={`Роадмап «${roadmap.title}»`}>
      <Box
        sx={{
          p: { xs: 2, sm: 3 },
          border: `1px solid ${c.border}`,
          borderRadius: `${radius.lg}px`,
          backgroundColor: c.surface,
        }}
      >
        <Stack direction="row" spacing={2} alignItems="flex-start" justifyContent="space-between">
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" component="div" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
              {roadmap.profession}
            </Typography>
            <Typography variant="h4" component="h2" tabIndex={-1} sx={{ overflowWrap: 'anywhere', '&:focus': { outline: 'none' } }}>
              {roadmap.title}
            </Typography>
          </Box>
          <Button onClick={onClose} variant="outlined" sx={{ flexShrink: 0 }}>Все роадмапы</Button>
        </Stack>

        {roadmap.description && (
          <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 680, overflowWrap: 'anywhere' }}>
            {roadmap.description}
          </Typography>
        )}

        <Box sx={{ mt: 3 }}>
          <Stack direction="row" spacing={2} justifyContent="space-between" alignItems="baseline" sx={{ mb: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {progress.completed} из {progress.total} {plural(progress.total, ['вопрос', 'вопроса', 'вопросов'])}{' '}
              выполнено
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {progress.percent}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={progress.percent}
            aria-label="Общий прогресс"
            sx={{ '& .MuiLinearProgress-bar': { backgroundColor: c.success } }}
          />
        </Box>

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'stretch', sm: 'center' }}
          justifyContent="space-between"
          sx={{ mt: 2.5 }}
        >
          <Stack direction="row" alignItems="center" sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}>
            <Typography variant="caption" sx={{ color: c.textMuted }}>
              {steps.length} {plural(steps.length, ['шаг', 'шага', 'шагов'])} · осталось {remaining}
            </Typography>
            {breakdown.map((entry) => (
              <Stack key={entry.difficulty} direction="row" spacing={0.75} alignItems="center">
                <DifficultyChip difficulty={entry.difficulty} />
                <Typography variant="caption" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
                  {entry.completed}/{entry.total}
                </Typography>
              </Stack>
            ))}
          </Stack>
          <Button
            variant="contained"
            startIcon={<PlayArrowIcon />}
            disabled={allDone || !nextItem}
            onClick={() => nextItem && onItemClick(nextItem.id)}
            sx={{ flexShrink: 0 }}
          >
            {allDone ? 'Все выполнено' : 'Продолжить обучение'}
          </Button>
        </Stack>
      </Box>

      {steps.length === 0 ? (
        <Box sx={{ mt: 3 }}>
          <EmptyState compact icon={<QuizIcon />} title="В этом роадмапе пока нет вопросов" />
        </Box>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(220px, 300px) minmax(0, 1fr)' }, gap: 2, mt: 3 }}>
          <Box sx={{ minWidth: 0 }}>
            <FormControl fullWidth size="small" sx={{ display: { xs: 'flex', md: 'none' } }}>
              <InputLabel id="roadmap-step-select">Шаг маршрута</InputLabel>
              <Select labelId="roadmap-step-select" label="Шаг маршрута" value={steps.find(step => expandedSteps.has(step.id))?.id ?? ''} onChange={event => onToggleStep(event.target.value)}>
                {steps.map((step, index) => <MenuItem key={step.id} value={step.id} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{index + 1}. {step.title} · {step.completed}/{step.total}</MenuItem>)}
              </Select>
            </FormControl>
            <Stack component="nav" aria-label="Шаги роадмапа" spacing={1} sx={{ display: { xs: 'none', md: 'flex' } }}>
              {steps.map((step, index) => <Button key={step.id} onClick={() => onToggleStep(step.id)} aria-current={expandedSteps.has(step.id) ? 'step' : undefined} variant={expandedSteps.has(step.id) ? 'contained' : 'outlined'} sx={{ justifyContent: 'space-between', textAlign: 'left', gap: 1, minWidth: 0, whiteSpace: 'normal' }}><Box component="span" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{index + 1}. {step.title}</Box><Box component="span" sx={{ flexShrink: 0 }}>{step.completed}/{step.total}</Box></Button>)}
            </Stack>
          </Box>
          <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, minWidth: 0 }}>
            {steps.map((step, index) => expandedSteps.has(step.id) && <Box key={step.id}><TimelineStep step={step} index={index} isLast expanded pendingItems={pendingItems} onToggle={() => {}} onToggleCompletion={onToggleCompletion} onItemClick={onItemClick} />{index + 1 < steps.length && <Button onClick={() => onToggleStep(steps[index + 1].id)}>Следующий шаг →</Button>}</Box>)}
          </Box>
        </Box>
      )}
    </Box>
  );
};
