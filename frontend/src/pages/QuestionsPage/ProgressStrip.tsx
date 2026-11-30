import { Box, ButtonBase, LinearProgress, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { DIFFICULTIES, DIFFICULTY_LABELS, plural } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';

export interface CompletionSummary {
  completed: number;
  total: number;
  percentage: number;
}

interface ProgressStripProps {
  /** null, если статистику выполнения получить не удалось. */
  completion: CompletionSummary | null;
  /** Количество вопросов каждой сложности в текущей выборке. */
  counts: Record<Difficulty, number>;
  activeDifficulty: string;
  onDifficultySelect: (value: Difficulty | '') => void;
}

export const ProgressStrip = ({ completion, counts, activeDifficulty, onDifficultySelect }: ProgressStripProps) => {
  const { c, difficulty } = useTokens();

  return (
    <Box
      sx={{
        border: `1px solid ${c.border}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.surface,
        px: { xs: 2, sm: 2.5 },
        py: 1.5,
      }}
    >
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={{ xs: 1.5, md: 3 }}
        alignItems={{ xs: 'stretch', md: 'center' }}
      >
        {completion && (
          <Stack direction="row" spacing={2} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, flexShrink: 0 }}>
              Выполнено {completion.completed} из {completion.total}
            </Typography>
            <LinearProgress
              variant="determinate"
              value={Math.min(Math.max(completion.percentage, 0), 100)}
              aria-label="Прогресс выполнения"
              sx={{
                flex: 1,
                minWidth: 48,
                height: 6,
                borderRadius: `${radius.pill}px`,
                backgroundColor: c.surface2,
                '& .MuiLinearProgress-bar': { backgroundColor: c.success, borderRadius: `${radius.pill}px` },
              }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, flexShrink: 0 }}>
              {Math.round(completion.percentage)}%
            </Typography>
          </Stack>
        )}

        <Stack
          direction="row"
          spacing={0.5}
          sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 0.5, ml: { md: completion ? 0 : 'auto' } }}
        >
          {DIFFICULTIES.map((d) => {
            const active = activeDifficulty === d;
            const label = `${DIFFICULTY_LABELS[d]}: ${counts[d]} ${plural(counts[d], ['вопрос', 'вопроса', 'вопросов'])}`;
            return (
              <ButtonBase
                key={d}
                onClick={() => onDifficultySelect(active ? '' : d)}
                aria-pressed={active}
                aria-label={active ? `${label}. Снять фильтр` : `${label}. Показать только их`}
                title={active ? 'Снять фильтр по сложности' : `Показать только: ${DIFFICULTY_LABELS[d]}`}
                sx={{
                  minHeight: 36,
                  px: 1.25,
                  gap: 0.75,
                  borderRadius: `${radius.sm}px`,
                  border: `1px solid ${active ? c.borderStrong : 'transparent'}`,
                  backgroundColor: active ? c.surface2 : 'transparent',
                  color: active ? c.text : c.textMuted,
                  fontSize: '0.8125rem',
                  transition: 'border-color 0.15s ease, background-color 0.15s ease',
                  '&:hover': { backgroundColor: c.surface2 },
                }}
              >
                <Box
                  component="span"
                  sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: difficulty[d].fg, flexShrink: 0 }}
                />
                {DIFFICULTY_LABELS[d]}
                <Box component="span" sx={{ fontWeight: 600, color: c.text }}>
                  {counts[d]}
                </Box>
              </ButtonBase>
            );
          })}
        </Stack>
      </Stack>
    </Box>
  );
};
