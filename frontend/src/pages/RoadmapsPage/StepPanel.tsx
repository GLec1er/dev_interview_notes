import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, ButtonBase, IconButton, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import {
  AccountTreeOutlined as SimulatorIcon,
  ArrowForward as ArrowForwardIcon,
  CheckCircle as CheckCircleIcon,
  ChevronRight as ChevronRightIcon,
  LockOutlined as LockIcon,
  RadioButtonUnchecked as RadioButtonUncheckedIcon,
  RecordVoiceOverOutlined as InterviewIcon,
  RemoveCircle as PartialIcon,
  Cancel as FailedIcon,
} from '@mui/icons-material';
import type { RoadmapQuestionItem } from '../../services/roadmapService';
import { DifficultyChip } from '../../components/ui';
import { MASTERY_LABEL, useMasteryColor } from '../../components/ui/masteryLevels';
import type { MasteryLevel } from '../../types';
import { radius, useTokens } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { RoadmapStep } from './roadmapUtils';

interface ItemRowProps {
  item: RoadmapQuestionItem;
  level: MasteryLevel | null;
  pending: boolean;
  onToggleCompletion: (itemId: string, completed: boolean) => void;
  onOpen: (questionId: string) => void;
}

const LevelIcon = ({ level }: { level: MasteryLevel | null }) => {
  const sx = { fontSize: 20 };
  if (level === 'passed') return <CheckCircleIcon sx={sx} />;
  if (level === 'partial') return <PartialIcon sx={sx} />;
  if (level === 'failed') return <FailedIcon sx={sx} />;
  return <RadioButtonUncheckedIcon sx={sx} />;
};

const ItemRow = ({ item, level, pending, onToggleCompletion, onOpen }: ItemRowProps) => {
  const { c } = useTokens();
  const color = useMasteryColor()(level);
  const passed = level === 'passed';
  return (
    <Box
      component="li"
      sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.5, '& + &': { borderTop: `1px solid ${c.border}` } }}
    >
      <Tooltip placement="left" title={passed ?'Снять «Прошёл»' : level ? `${MASTERY_LABEL[level]} · отметить «Прошёл»` : 'Отметить «Прошёл»'}>
        <span>
          <IconButton
            onClick={() => onToggleCompletion(item.id, !passed)}
            disabled={pending}
            aria-pressed={passed}
            aria-label={passed ? 'Снять отметку о выполнении' : 'Отметить как выполненный'}
            sx={{ width: 36, height: 36, color: color.fg }}
          >
            <LevelIcon level={level} />
          </IconButton>
        </span>
      </Tooltip>
      <ButtonBase
        onClick={() => onOpen(item.id)}
        sx={{
          flex: 1,
          minWidth: 0,
          minHeight: 40,
          px: 1,
          py: 0.75,
          gap: 1,
          justifyContent: 'flex-start',
          textAlign: 'left',
          borderRadius: `${radius.md}px`,
          '&:hover': { backgroundColor: c.surfaceHover },
          '&:hover .rm-arrow': { color: c.text },
        }}
      >
        <Typography
          variant="body2"
          component="span"
          sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', color: passed ? c.textMuted : c.text }}
        >
          {item.title}
        </Typography>
        <DifficultyChip difficulty={item.difficulty} sx={{ flexShrink: 0 }} />
        <ChevronRightIcon className="rm-arrow" sx={{ fontSize: 18, color: c.textSubtle, flexShrink: 0 }} />
      </ButtonBase>
    </Box>
  );
};

interface StepPanelProps {
  step: RoadmapStep;
  index: number;
  stepsCount: number;
  /** Шаг, после которого откроется этот (для закрытых шагов). */
  blockedBy: RoadmapStep | null;
  levelOf: (id: string) => MasteryLevel | null;
  pendingItems: Set<string>;
  onToggleCompletion: (itemId: string, completed: boolean) => void;
  onOpenQuestion: (questionId: string) => void;
  onInterview: (stepId: string) => void;
  /** Ручная отметка шага-ссылки (главы симулятора). */
  onToggleLink: (step: RoadmapStep, done: boolean) => void;
  linkPending: boolean;
  onNext: (() => void) | null;
}

/** Открытый шаг: что в нём, как продвинуться, и кнопка пройти шаг собеседованием с Битом. */
export const StepPanel = ({
  step,
  index,
  stepsCount,
  blockedBy,
  levelOf,
  pendingItems,
  onToggleCompletion,
  onOpenQuestion,
  onInterview,
  onToggleLink,
  linkPending,
  onNext,
}: StepPanelProps) => {
  const { c } = useTokens();
  const percent = step.total > 0 ? Math.round((step.completed / step.total) * 100) : 0;
  const done = step.status === 'completed';
  // Бит спрашивает только вопросы шага: глава симулятора отмечается отдельно
  const hasQuestions = step.items.length > 0;
  const left = step.items.filter((item) => !item.is_completed).length;
  const statusText = done ? 'пройден' : step.status === 'current' ? 'текущий' : 'впереди';
  const statusColor = done ? c.success : step.status === 'current' ? c.accent : c.textSubtle;

  return (
    <Box
      component="section"
      aria-labelledby="roadmap-step-title"
      sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface, overflow: 'hidden' }}
    >
      <Box sx={{ p: { xs: 2, sm: 2.5 }, borderBottom: `1px solid ${c.border}` }}>
        <Typography variant="caption" sx={{ color: statusColor, fontWeight: 600 }}>
          Шаг {index + 1} из {stepsCount} · {statusText}
        </Typography>
        <Typography id="roadmap-step-title" variant="h5" component="h2" sx={{ mt: 0.25, overflowWrap: 'anywhere' }}>
          {step.title}
        </Typography>
        {step.about && (
          <Typography variant="body2" sx={{ mt: 1, color: c.textMuted, lineHeight: 1.55 }}>
            {step.about}
          </Typography>
        )}
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 1.5 }}>
          <LinearProgress
            variant="determinate"
            value={percent}
            aria-label={`Шаг выполнен на ${percent}%`}
            sx={{ flex: 1, height: 6, '& .MuiLinearProgress-bar': { backgroundColor: c.success } }}
          />
          <Typography variant="caption" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            {step.completed}/{step.total}
          </Typography>
        </Stack>

        {blockedBy && (
          <Stack
            direction="row"
            spacing={1}
            alignItems="flex-start"
            sx={{ mt: 2, p: 1.25, borderRadius: `${radius.md}px`, backgroundColor: c.surface2, color: c.textMuted }}
          >
            <LockIcon sx={{ fontSize: 18, mt: '1px' }} />
            <Typography variant="caption" sx={{ lineHeight: 1.45 }}>
              Шаг откроется после «{blockedBy.title}». Заглянуть можно уже сейчас.
            </Typography>
          </Stack>
        )}

        {step.link && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
            <Button
              component={RouterLink}
              to={step.link}
              variant={blockedBy || hasQuestions ? 'outlined' : 'contained'}
              startIcon={<SimulatorIcon />}
            >
              Открыть в симуляторе
            </Button>
            <Button
              variant="text"
              color={step.linkDone ? 'success' : 'primary'}
              startIcon={step.linkDone ? <CheckCircleIcon /> : <RadioButtonUncheckedIcon />}
              aria-pressed={step.linkDone}
              disabled={linkPending}
              onClick={() => onToggleLink(step, !step.linkDone)}
            >
              {step.linkDone ? 'Глава пройдена' : 'Отметить пройденной'}
            </Button>
          </Stack>
        )}

        {hasQuestions && (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
            <Button
              variant={blockedBy ? 'outlined' : 'contained'}
              startIcon={<InterviewIcon />}
              onClick={() => onInterview(step.id)}
            >
              {done ? 'Повторить с Битом' : 'Пройти шаг с Битом'}
            </Button>
          </Stack>
        )}
        {!done && hasQuestions && left > 0 && !blockedBy && (
          <Typography variant="caption" sx={{ display: 'block', mt: 1, color: c.textSubtle }}>
            Бит задаст {left} {plural(left, ['вопрос', 'вопроса', 'вопросов'])} как на собеседовании, ИИ оценит ответы и
            отметит пройденные.
          </Typography>
        )}
      </Box>

      {step.items.length === 0 && step.link ? null : step.items.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ px: 2.5, py: 2 }}>
          В этом шаге пока нет вопросов
        </Typography>
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, py: 0.5 }}>
          {step.items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              level={levelOf(item.id)}
              pending={pendingItems.has(item.id)}
              onToggleCompletion={onToggleCompletion}
              onOpen={onOpenQuestion}
            />
          ))}
        </Box>
      )}

      {onNext && (
        <Box sx={{ px: 1.5, py: 1, borderTop: `1px solid ${c.border}`, display: 'flex', justifyContent: 'flex-end' }}>
          <Button size="small" endIcon={<ArrowForwardIcon />} onClick={onNext}>
            Следующий шаг
          </Button>
        </Box>
      )}
    </Box>
  );
};
