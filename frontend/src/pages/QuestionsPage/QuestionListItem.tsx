import { useEffect, useState } from 'react';
import { Box, Chip, CircularProgress, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { CheckCircle, PersonOutline, RadioButtonUnchecked } from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { questionCompletionService } from '../../services/questionCompletionService';
import type { Question } from '../../types';
import { radius, useTokens } from '../../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../../utils/difficulty';

interface QuestionListItemProps {
  question: Question;
  index: number;
  categoryName: string | null;
  currentUserId?: string;
  onCompletionChange: () => void;
}

export const QuestionListItem = ({
  question,
  index,
  categoryName,
  currentUserId,
  onCompletionChange,
}: QuestionListItemProps) => {
  const { c, mode, shadow } = useTokens();
  const difficultyColors = getDifficultyColors(question.difficulty, mode);
  const [isCompleted, setIsCompleted] = useState<boolean | null>(null);
  const [isCompletionLoading, setIsCompletionLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    questionCompletionService
      .isQuestionCompleted(question.id)
      .then((result) => {
        if (!cancelled) setIsCompleted(result.is_completed);
      })
      .catch((err) => console.error('Failed to check completion status:', err));
    return () => {
      cancelled = true;
    };
  }, [question.id]);

  const handleToggleCompletion = async () => {
    try {
      setIsCompletionLoading(true);
      if (isCompleted) {
        await questionCompletionService.unmarkQuestionComplete(question.id);
        setIsCompleted(false);
      } else {
        await questionCompletionService.markQuestionComplete(question.id);
        setIsCompleted(true);
      }
      onCompletionChange();
    } catch (err) {
      console.error('Failed to toggle completion:', err);
    } finally {
      setIsCompletionLoading(false);
    }
  };

  const isOwnQuestion = Boolean(question.user_id) && question.user_id === currentUserId;
  const completionLabel = isCompleted === null ? 'Статус прохождения недоступен' : isCompleted ? 'Снять отметку о выполнении' : 'Отметить выполненным';

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr) auto', md: '40px minmax(0, 2fr) minmax(110px, 1fr) 120px minmax(0, 1fr) auto' }, alignItems: 'center', gap: 1.5, p: { xs: 1.5, sm: 2 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface, boxShadow: shadow.sm, '&:focus-within': { borderColor: c.accentBorder } }}>
      <Typography sx={{ display: { xs: 'none', md: 'block' }, color: c.textMuted, fontSize: '.8rem' }}>{String(index).padStart(2, '0')}</Typography>
      <Box sx={{ minWidth: 0 }}><Typography component={RouterLink} to={`/questions/${question.id}`} sx={{ color: c.text, fontWeight: 650, overflowWrap: 'anywhere', '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 } }}>{question.title}</Typography>
        <Stack direction="row" spacing={1} sx={{ display: { xs: 'flex', md: 'none' }, flexWrap: 'wrap', rowGap: 1, mt: 1, alignItems: 'center' }}>
          {categoryName && <Typography variant="caption">{categoryName}</Typography>}
          <Chip size="small" label={getDifficultyLabel(question.difficulty)} sx={{ color: difficultyColors.fg, bgcolor: difficultyColors.bg }} />
          {(question.companies ?? []).map(company => <Typography key={company.id} variant="caption">{company.name}</Typography>)}
          {isOwnQuestion && <Chip size="small" icon={<PersonOutline />} label="Мой вопрос" />}
        </Stack>
      </Box>
      <Typography variant="body2" sx={{ display: { xs: 'none', md: 'block' }, overflowWrap: 'anywhere' }}>{categoryName || '—'}</Typography>
      <Box sx={{ display: { xs: 'none', md: 'block' } }}><Chip size="small" label={getDifficultyLabel(question.difficulty)} sx={{ color: difficultyColors.fg, bgcolor: difficultyColors.bg }} /></Box>
      <Typography variant="caption" sx={{ display: { xs: 'none', md: 'block' }, overflowWrap: 'anywhere' }}>{(question.companies ?? []).map(company => company.name).join(', ')}</Typography>
      <Tooltip title={completionLabel}><span><IconButton aria-label={completionLabel} aria-pressed={isCompleted ?? undefined} onClick={handleToggleCompletion} disabled={isCompletionLoading || isCompleted === null} sx={{ width: 36, height: 36, color: isCompleted ? c.success : c.textSubtle }}>{isCompletionLoading ? <CircularProgress size={16} color="inherit" /> : isCompleted ? <CheckCircle sx={{ fontSize: 20 }} /> : <RadioButtonUnchecked sx={{ fontSize: 20 }} />}</IconButton></span></Tooltip>
    </Box>
  );
};
