import { Box, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useProgress, useSetMastery } from '../../queries/progress';
import { MasteryIconButton } from '../../components/ui/Mastery';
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
  const { levelOf, isSuccess } = useProgress();
  const setMastery = useSetMastery();
  const level = isSuccess ? levelOf(question.id) : null;

  const isOwnQuestion = Boolean(question.user_id) && question.user_id === currentUserId;

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) minmax(0,1fr) 40px', md: 'minmax(0,1fr) 110px minmax(100px,.34fr) 40px' }, gridTemplateAreas: { xs: '"title title done" "difficulty companies done"', md: '"title difficulty companies done"' }, alignItems: 'center', columnGap: 1.25, rowGap: 0.25, minWidth: 0, minHeight: 58, px: { xs: 1.5, sm: 2 }, py: 1, borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 }, '&:hover': { bgcolor: c.surfaceHover }, '&:focus-within': { outline: `1px solid ${c.accent}`, outlineOffset: '-2px' } }}>
      <Box sx={{ gridArea: 'title', minWidth: 0 }}>
        <Typography component={RouterLink} to={`/questions/${question.slug}`} sx={{ display: 'inline', color: c.text, fontSize: '.875rem', fontWeight: 650, lineHeight: 1.35, textDecoration: 'none', overflowWrap: 'anywhere', '&:hover': { color: c.accent, textDecoration: 'underline' }, '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 } }}>{question.title}</Typography>
        <Typography variant="caption" sx={{ display: 'block', color: c.textMuted, mt: .25 }}>{categoryName || '—'}{isOwnQuestion ? ' · Мой вопрос' : ''}</Typography>
      </Box>
      <Stack direction="row" alignItems="center" spacing={.75} sx={{ gridArea: 'difficulty', color: difficultyColors.fg, minWidth: 0 }}><Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor', flexShrink: 0 }} /><Typography variant="caption" sx={{ fontWeight: 550 }}>{getDifficultyLabel(question.difficulty)}</Typography></Stack>
      <Typography variant="caption" sx={{ gridArea: 'companies', color: c.textMuted, overflowWrap: 'anywhere' }}>{(question.companies ?? []).map(company => company.name).join(', ') || '—'}</Typography>
      <Box sx={{ gridArea: 'done', justifySelf: 'center' }}><MasteryIconButton level={level} disabled={!isSuccess} onSelect={(next) => setMastery.mutate({ id: question.id, level: next }, { onError: (err) => console.error('Failed to set mastery:', err) })} /></Box>
    </Box>
  );
};
