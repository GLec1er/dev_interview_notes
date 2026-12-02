import { Box, ButtonBase, Stack, Typography } from '@mui/material';
import { useTokens } from '../../theme/tokens';
import { DIFFICULTIES, DIFFICULTY_LABELS, plural } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';

export interface CompletionSummary {
  completed: number;
  total: number;
  percentage: number;
}

interface ProgressStripProps {
  completion: CompletionSummary | null;
  counts: Record<Difficulty, number>;
  activeDifficulty: string;
  onDifficultySelect: (value: Difficulty | '') => void;
}

export const ProgressStrip = ({ completion, counts, activeDifficulty, onDifficultySelect }: ProgressStripProps) => {
  const { c, difficulty } = useTokens();
  return (
    <Box sx={{ px: 2, py: 1.15, borderBottom: `1px solid ${c.border}` }}>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" gap={1} flexWrap="wrap">
        <Typography sx={{ fontWeight: 700, fontSize: '.875rem' }}>Все вопросы</Typography>
        {completion && <Typography variant="caption" color="text.secondary">Выполнено {completion.completed} из {completion.total} · {Math.round(completion.percentage)}%</Typography>}
      </Stack>
      <Stack direction="row" gap={1.5} flexWrap="wrap" sx={{ mt: .5 }}>
        {DIFFICULTIES.map(d => <ButtonBase key={d} onClick={() => onDifficultySelect(activeDifficulty === d ? '' : d)} aria-pressed={activeDifficulty === d} aria-label={`${DIFFICULTY_LABELS[d]}: ${counts[d]} ${plural(counts[d], ['вопрос', 'вопроса', 'вопросов'])}`} sx={{ gap: .6, fontSize: '.75rem', color: difficulty[d].fg, borderRadius: '4px', fontWeight: activeDifficulty === d ? 700 : 500, '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 } }}><Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor' }} />{DIFFICULTY_LABELS[d]} {counts[d]}</ButtonBase>)}
      </Stack>
    </Box>
  );
};
