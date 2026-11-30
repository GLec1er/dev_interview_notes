import { useEffect, useState } from 'react';
import { Chip, CircularProgress, IconButton, Tooltip } from '@mui/material';
import { CheckCircle, PersonOutline, RadioButtonUnchecked } from '@mui/icons-material';
import { questionCompletionService } from '../../services/questionCompletionService';
import type { Question } from '../../types';
import { QuestionCard } from '../../components/ui';
import { useTokens } from '../../theme/tokens';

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
  const { c } = useTokens();
  const [isCompleted, setIsCompleted] = useState(false);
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
  const completionLabel = isCompleted ? 'Снять отметку о выполнении' : 'Отметить выполненным';

  return (
    <QuestionCard
      question={{
        id: question.id,
        title: question.title,
        difficulty: question.difficulty,
        category: categoryName ? { name: categoryName } : undefined,
        company: question.company
          ? { name: question.company.name, logo_url: question.company.logo_url }
          : undefined,
      }}
      index={index}
      footer={
        isOwnQuestion ? (
          <Chip size="small" icon={<PersonOutline sx={{ fontSize: 14 }} />} label="Мой вопрос" />
        ) : undefined
      }
      actions={
        <Tooltip title={completionLabel}>
          <span>
            <IconButton
              aria-label={completionLabel}
              aria-pressed={isCompleted}
              onClick={handleToggleCompletion}
              disabled={isCompletionLoading}
              sx={{ width: 36, height: 36, color: isCompleted ? c.success : c.textSubtle }}
            >
              {isCompletionLoading ? (
                <CircularProgress size={16} color="inherit" />
              ) : isCompleted ? (
                <CheckCircle sx={{ fontSize: 20 }} />
              ) : (
                <RadioButtonUnchecked sx={{ fontSize: 20 }} />
              )}
            </IconButton>
          </span>
        </Tooltip>
      }
    />
  );
};
