import { Box, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { CheckCircle, RadioButtonUnchecked } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useProgress, useToggleCompleted } from '../../queries/progress';
import type { Question } from '../../types';
import { useTokens } from '../../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../../utils/difficulty';

interface QuestionListItemProps {
  question: Question;
  categoryName: string | null;
  currentUserId?: string;
}

export const QuestionListItem = ({
  question,
  categoryName,
  currentUserId,
}: QuestionListItemProps) => {
  const { c, mode } = useTokens();
  const difficultyColors = getDifficultyColors(question.difficulty, mode);
  const { completed, isSuccess } = useProgress();
  const toggle = useToggleCompleted();
  const isCompleted = isSuccess ? completed.has(question.id) : null;

  // Оптимистично: кэш progress меняется сразу, повторный клик не блокируется (запросы идемпотентны).
  const handleToggleCompletion = () => {
    toggle.mutate({ id: question.id, on: !isCompleted }, { onError: (err) => console.error('Failed to toggle completion:', err) });
  };

  const isOwnQuestion = Boolean(question.user_id) && question.user_id === currentUserId;
  const completionLabel = isCompleted === null ? 'Статус прохождения недоступен' : isCompleted ? 'Снять отметку о выполнении' : 'Отметить выполненным';

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) minmax(0,1fr) 40px', md: 'minmax(0,1fr) 110px minmax(100px,.34fr) 40px' }, gridTemplateAreas: { xs: '"title title done" "difficulty companies done"', md: '"title difficulty companies done"' }, alignItems: 'center', columnGap: 1.25, rowGap: 0.25, minWidth: 0, minHeight: 58, px: { xs: 1.5, sm: 2 }, py: 1, borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 }, '&:hover': { bgcolor: c.surfaceHover }, '&:focus-within': { outline: `1px solid ${c.accent}`, outlineOffset: '-2px' } }}>
      <Box sx={{ gridArea: 'title', minWidth: 0 }}>
        <Typography component={RouterLink} to={`/questions/${question.slug}`} sx={{ display: 'inline', color: c.text, fontSize: '.875rem', fontWeight: 650, lineHeight: 1.35, textDecoration: 'none', overflowWrap: 'anywhere', '&:hover': { color: c.accent, textDecoration: 'underline' }, '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 } }}>{question.title}</Typography>
        <Typography variant="caption" sx={{ display: 'block', color: c.textMuted, mt: .25 }}>{categoryName || '—'}{isOwnQuestion ? ' · Мой вопрос' : ''}</Typography>
      </Box>
      <Stack direction="row" alignItems="center" spacing={.75} sx={{ gridArea: 'difficulty', color: difficultyColors.fg, minWidth: 0 }}><Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor', flexShrink: 0 }} /><Typography variant="caption" sx={{ fontWeight: 550 }}>{getDifficultyLabel(question.difficulty)}</Typography></Stack>
      <Typography variant="caption" sx={{ gridArea: 'companies', color: c.textMuted, overflowWrap: 'anywhere' }}>{(question.companies ?? []).map(company => company.name).join(', ') || '—'}</Typography>
      <Tooltip title={completionLabel}><span style={{ gridArea: 'done', justifySelf: 'center' }}><IconButton aria-label={completionLabel} aria-pressed={isCompleted ?? undefined} onClick={handleToggleCompletion} disabled={isCompleted === null} sx={{ width: 40, height: 40, color: isCompleted ? c.accent : c.textSubtle, '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 } }}>{isCompleted ? <CheckCircle sx={{ fontSize: 19 }} /> : <RadioButtonUnchecked sx={{ fontSize: 19 }} />}</IconButton></span></Tooltip>
    </Box>
  );
};
