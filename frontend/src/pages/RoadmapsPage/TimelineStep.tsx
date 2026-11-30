import { Box, ButtonBase, IconButton, LinearProgress, Typography } from '@mui/material';
import {
  Check as CheckIcon,
  CheckCircle as CheckCircleIcon,
  ChevronRight as ChevronRightIcon,
  ExpandMore as ExpandMoreIcon,
  RadioButtonUnchecked as RadioButtonUncheckedIcon,
} from '@mui/icons-material';
import type { RoadmapQuestionItem } from '../../services/roadmapService';
import { DifficultyChip } from '../../components/ui';
import { radius, useTokens } from '../../theme/tokens';
import type { RoadmapStep, StepStatus } from './roadmapUtils';

const NODE_SIZE = 28;
/** Минимальная высота шапки шага: узел на рельсе выравнивается по её центру. */
const STEP_HEADER_MIN_HEIGHT = 56;

const STATUS_LABELS: Record<StepStatus, string> = {
  completed: 'пройден',
  current: 'текущий',
  future: '',
};

const StepNode = ({ status, number }: { status: StepStatus; number: number }) => {
  const { c } = useTokens();
  const base = {
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    mt: `${(STEP_HEADER_MIN_HEIGHT - NODE_SIZE) / 2}px`,
  };

  if (status === 'completed') {
    return (
      <Box aria-hidden sx={{ ...base, backgroundColor: c.success, color: c.bg }}>
        <CheckIcon sx={{ fontSize: 16 }} />
      </Box>
    );
  }
  if (status === 'current') {
    return (
      <Box aria-hidden sx={{ ...base, border: `2px solid ${c.accent}`, backgroundColor: c.surface }}>
        <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: c.accent }} />
      </Box>
    );
  }
  return (
    <Box
      aria-hidden
      sx={{
        ...base,
        border: `1px solid ${c.borderStrong}`,
        backgroundColor: c.surface,
        color: c.textSubtle,
        fontSize: '0.75rem',
        fontWeight: 500,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {number}
    </Box>
  );
};

interface StepItemRowProps {
  item: RoadmapQuestionItem;
  pending: boolean;
  onToggleCompletion: (itemId: string, completed: boolean) => void;
  onItemClick: (questionId: string) => void;
}

const StepItemRow = ({ item, pending, onToggleCompletion, onItemClick }: StepItemRowProps) => {
  const { c } = useTokens();
  const completed = Boolean(item.is_completed);

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        px: { xs: 0.75, sm: 1.25 },
        py: 0.5,
        '& + &': { borderTop: `1px solid ${c.border}` },
      }}
    >
      <IconButton
        onClick={() => onToggleCompletion(item.id, !completed)}
        disabled={pending}
        aria-pressed={completed}
        aria-label={completed ? 'Снять отметку о выполнении' : 'Отметить как выполненный'}
        sx={{ width: 36, height: 36, flexShrink: 0, color: completed ? c.success : c.textSubtle }}
      >
        {completed ? <CheckCircleIcon sx={{ fontSize: 20 }} /> : <RadioButtonUncheckedIcon sx={{ fontSize: 20 }} />}
      </IconButton>
      <ButtonBase
        onClick={() => onItemClick(item.id)}
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 36,
          px: 1,
          py: 0.75,
          gap: 1,
          justifyContent: 'flex-start',
          textAlign: 'left',
          borderRadius: `${radius.md}px`,
          transition: 'background-color 0.15s ease',
          '&:hover': { backgroundColor: c.surfaceHover },
          '&:hover .roadmap-item-arrow': { color: c.text },
        }}
      >
        <Box
          component="span"
          sx={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: { xs: 0.5, sm: 1.5 },
          }}
        >
          <Typography
            variant="body2"
            component="span"
            sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', color: completed ? c.textMuted : c.text }}
          >
            {item.title}
          </Typography>
          <DifficultyChip difficulty={item.difficulty} sx={{ flexShrink: 0 }} />
        </Box>
        <ChevronRightIcon className="roadmap-item-arrow" sx={{ fontSize: 18, color: c.textSubtle, flexShrink: 0 }} />
      </ButtonBase>
    </Box>
  );
};

interface TimelineStepProps {
  step: RoadmapStep;
  index: number;
  isLast: boolean;
  expanded: boolean;
  pendingItems: Set<string>;
  onToggle: (stepId: string) => void;
  onToggleCompletion: (itemId: string, completed: boolean) => void;
  onItemClick: (questionId: string) => void;
}

export const TimelineStep = ({
  step,
  index,
  isLast,
  expanded,
  pendingItems,
  onToggle,
  onToggleCompletion,
  onItemClick,
}: TimelineStepProps) => {
  const { c, shadow } = useTokens();
  const percent = step.total > 0 ? (step.completed / step.total) * 100 : 0;
  const statusLabel = STATUS_LABELS[step.status];
  const panelId = `roadmap-step-${step.id}`;

  return (
    <Box
      component="li"
      sx={{ display: 'grid', gridTemplateColumns: `${NODE_SIZE}px minmax(0, 1fr)`, columnGap: { xs: 1.5, sm: 2 } }}
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <StepNode status={step.status} number={index + 1} />
        {!isLast && <Box sx={{ flex: 1, width: '1px', mt: 0.5, backgroundColor: c.border }} />}
      </Box>

      <Box sx={{ minWidth: 0, pb: isLast ? 0 : 1.5 }}>
        <Box
          sx={{
            border: `1px solid ${c.border}`,
            borderRadius: `${radius.lg}px`,
            backgroundColor: c.surface,
            overflow: 'hidden',
            transition: 'border-color 0.15s ease',
            '&:hover': { borderColor: c.borderStrong },
          }}
        >
          <ButtonBase
            onClick={() => onToggle(step.id)}
            aria-expanded={expanded}
            aria-controls={panelId}
            sx={{
              width: '100%',
              minHeight: STEP_HEADER_MIN_HEIGHT,
              px: { xs: 1.5, sm: 2 },
              py: 1,
              gap: 1.5,
              justifyContent: 'flex-start',
              textAlign: 'left',
              '&.Mui-focusVisible': { boxShadow: `inset ${shadow.focus}` },
            }}
          >
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                variant="caption"
                sx={{ display: 'block', color: step.status === 'current' ? c.accent : c.textSubtle }}
              >
                Шаг {index + 1}
                {statusLabel && ` · ${statusLabel}`}
              </Typography>
              <Typography
                variant="subtitle1"
                component="span"
                sx={{ display: 'block', fontWeight: 600, lineHeight: 1.35, overflowWrap: 'anywhere' }}
              >
                {step.title}
              </Typography>
            </Box>
            <Box component="span" sx={{ width: 72, flexShrink: 0, display: { xs: 'none', sm: 'block' } }}>
              <LinearProgress
                variant="determinate"
                value={percent}
                aria-hidden
                sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.success } }}
              />
            </Box>
            <Typography
              variant="caption"
              aria-label={`Выполнено ${step.completed} из ${step.total}`}
              sx={{ flexShrink: 0, color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}
            >
              {step.completed}/{step.total}
            </Typography>
            <ExpandMoreIcon
              sx={{
                flexShrink: 0,
                fontSize: 20,
                color: c.textMuted,
                transform: expanded ? 'rotate(180deg)' : 'none',
                transition: 'transform 0.15s ease',
              }}
            />
          </ButtonBase>

          {expanded && (
            <Box id={panelId} sx={{ borderTop: `1px solid ${c.border}`, py: 0.5 }}>
              {step.items.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, py: 1.5 }}>
                  В этом шаге пока нет вопросов
                </Typography>
              ) : (
                step.items.map((item) => (
                  <StepItemRow
                    key={item.id}
                    item={item}
                    pending={pendingItems.has(item.id)}
                    onToggleCompletion={onToggleCompletion}
                    onItemClick={onItemClick}
                  />
                ))
              )}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
};
