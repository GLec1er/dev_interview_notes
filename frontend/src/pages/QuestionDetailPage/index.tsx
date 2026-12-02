import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, CircularProgress, Container, IconButton, Snackbar } from '@mui/material';
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  KeyboardArrowUp as ScrollTopIcon,
} from '@mui/icons-material';
import { useAuth } from '../../context/auth-context';
import { questionCompletionService } from '../../services/questionCompletionService';
import { favoriteService } from '../../services/favoriteService';
import { ContentRendererQuestion } from '../../components/ContentRendererQuestion';
import { ConfirmDialog, PageHeader } from '../../components/ui';
import { layout, useTokens } from '../../theme/tokens';
import { AdminMenu } from './AdminMenu';
import { AnswersSection } from './AnswersSection';
import { AnswerDialog, QuestionEditDialog } from './EditDialogs';
import { DesktopActions, MobileActionBar } from './QuestionActions';
import { QuestionHeader } from './QuestionHeader';
import { useNextQuestion } from './useNextQuestion';
import { useQuestionAdmin } from './useQuestionAdmin';
import { useQuestionDetail } from './useQuestionDetail';
import type { Notify, Severity } from './utils';

export const QuestionDetailPage = () => {
  const { questionId } = useParams<{ questionId: string }>();
  // Новый ключ при переходе к другому вопросу сбрасывает всё локальное состояние страницы.
  return <QuestionDetailView key={questionId} questionId={questionId} />;
};

const QuestionDetailView = ({ questionId }: { questionId?: string }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { c } = useTokens();
  const isAdmin = Boolean(user?.is_admin);

  const { isLoading, error, question, answers, answersError, categories, category, reload, removeAnswer } =
    useQuestionDetail(questionId);
  const nextId = useNextQuestion(question);

  const [toast, setToast] = useState<{ message: string; severity: Severity } | null>(null);
  const notify = useCallback<Notify>((message, severity = 'success') => setToast({ message, severity }), []);

  const [expandedSolutions, setExpandedSolutions] = useState<number[]>([0]);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isCompletionLoading, setIsCompletionLoading] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const admin = useQuestionAdmin({
    questionId,
    question,
    isAdmin,
    reload,
    removeAnswer,
    notify,
    onQuestionDeleted: () => navigate('/questions'),
  });

  useEffect(() => {
    const handleScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!questionId) return;
    let cancelled = false;

    questionCompletionService
      .isQuestionCompleted(questionId)
      .then((result) => {
        if (!cancelled) setIsCompleted(result.is_completed);
      })
      .catch((err) => console.error('Failed to check completion status:', err));

    favoriteService
      .isFavorite(questionId)
      .then((result) => {
        if (!cancelled) setIsBookmarked(result.is_favorited);
      })
      .catch((err) => console.error('Failed to check favorite status:', err));

    return () => {
      cancelled = true;
    };
  }, [questionId]);

  const handleSolutionToggle = (index: number) => {
    setExpandedSolutions((prev) => (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]));
  };

  const handleBookmarkToggle = async () => {
    if (!questionId) return;
    try {
      if (isBookmarked) {
        await favoriteService.removeFromFavorites(questionId);
        setIsBookmarked(false);
        notify('Удалено из избранного');
      } else {
        await favoriteService.addToFavorites(questionId);
        setIsBookmarked(true);
        notify('Добавлено в избранное');
      }
    } catch (err) {
      console.error('Failed to toggle favorite:', err);
      notify('Ошибка при обновлении избранного', 'error');
    }
  };

  const handleToggleCompletion = async () => {
    if (!questionId) return;
    try {
      setIsCompletionLoading(true);
      if (isCompleted) {
        await questionCompletionService.unmarkQuestionComplete(questionId);
        setIsCompleted(false);
        notify('Отметка выполнения удалена');
      } else {
        await questionCompletionService.markQuestionComplete(questionId);
        setIsCompleted(true);
        notify('Вопрос отмечен как выполненный');
      }
    } catch (err) {
      console.error('Failed to toggle completion:', err);
      notify('Ошибка при обновлении статуса', 'error');
    } finally {
      setIsCompletionLoading(false);
    }
  };

  const handleShareQuestion = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify('Ссылка скопирована в буфер обмена');
    } catch (err) {
      console.error('Failed to copy link:', err);
      notify('Не удалось скопировать ссылку', 'error');
    }
  };

  if (isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (error || !question) {
    return (
      <Container maxWidth="lg">
        <Box sx={{ maxWidth: layout.readingWidth, mx: 'auto', pb: 10 }}>
          <PageHeader title="Не удалось открыть вопрос" back={{ to: '/questions', label: 'Все вопросы' }} />
          <Alert severity="error">{error || 'Вопрос не найден'}</Alert>
        </Box>
      </Container>
    );
  }

  const actionProps = {
    isCompleted,
    completionLoading: isCompletionLoading,
    onToggleCompletion: handleToggleCompletion,
    isBookmarked,
    onToggleBookmark: handleBookmarkToggle,
    onShare: handleShareQuestion,
    nextId,
    onNext: () => nextId && navigate(`/questions/${nextId}`),
    onAll: () => navigate('/questions'),
  };

  return (
    <Box sx={{ pb: { xs: 0, md: 10 } }}>
      <Container maxWidth="lg">
        <Box sx={{ maxWidth: layout.readingWidth, mx: 'auto', minWidth: 0 }}>
          <QuestionHeader
            question={question}
            category={category}
            isCompleted={isCompleted}
            answersCount={answers.length}
            menu={
              isAdmin ? (
                <AdminMenu
                  label="Действия с вопросом"
                  items={[
                    {
                      key: 'edit',
                      label: 'Редактировать вопрос',
                      icon: <EditIcon fontSize="small" />,
                      onClick: admin.openQuestionEdit,
                    },
                    {
                      key: 'add-answer',
                      label: 'Добавить ответ',
                      icon: <AddIcon fontSize="small" />,
                      onClick: admin.openAnswerAdd,
                    },
                    {
                      key: 'delete',
                      label: 'Удалить вопрос',
                      icon: <DeleteIcon fontSize="small" />,
                      onClick: admin.openQuestionDelete,
                      danger: true,
                      dividerBefore: true,
                    },
                  ]}
                />
              ) : undefined
            }
          />

          <DesktopActions {...actionProps} />

          <Box sx={{ mt: { xs: 3, md: 4 }, pt: { xs: 3, md: 4 }, borderTop: `1px solid ${c.border}`, minWidth: 0 }}>
            <ContentRendererQuestion blocks={question.content} />
          </Box>

          <AnswersSection
            answers={answers}
            loadFailed={answersError}
            onRetry={reload}
            expanded={expandedSolutions}
            onToggle={handleSolutionToggle}
            isAdmin={isAdmin}
            onAdd={admin.openAnswerAdd}
            onEdit={admin.openAnswerEdit}
            onDelete={admin.openAnswerDelete}
          />

          <MobileActionBar {...actionProps} />
        </Box>
      </Container>

      {showScrollTop && (
        <IconButton
          aria-label="Наверх"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          sx={{
            position: 'fixed',
            right: { xs: 16, md: 32 },
            bottom: { xs: 84, md: 32 },
            zIndex: (theme) => theme.zIndex.speedDial,
            width: 40,
            height: 40,
            backgroundColor: c.surface,
            border: `1px solid ${c.border}`,
            '&:hover': { backgroundColor: c.surfaceHover },
          }}
        >
          <ScrollTopIcon fontSize="small" />
        </IconButton>
      )}

      {isAdmin && (
        <>
          <QuestionEditDialog {...admin.questionEdit} categories={categories} />
          <AnswerDialog {...admin.answerEdit} />
          <ConfirmDialog
            open={admin.questionDelete.open}
            title="Удалить вопрос?"
            description={`Вопрос «${question.title}» и все его ответы будут удалены. Это действие нельзя отменить.`}
            confirmText="Удалить вопрос"
            danger
            loading={admin.questionDelete.loading}
            onConfirm={admin.questionDelete.onConfirm}
            onClose={admin.questionDelete.onClose}
          />
          <ConfirmDialog
            open={admin.answerDelete.open}
            title="Удалить ответ?"
            description="Это действие нельзя отменить."
            confirmText="Удалить ответ"
            danger
            loading={admin.answerDelete.loading}
            onConfirm={admin.answerDelete.onConfirm}
            onClose={admin.answerDelete.onClose}
          />
        </>
      )}

      <Snackbar
        open={toast !== null}
        autoHideDuration={2500}
        onClose={(_event, reason) => {
          if (reason !== 'clickaway') setToast(null);
        }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        sx={{ bottom: { xs: 84, md: 24 } }}
      >
        <Alert severity={toast?.severity ?? 'success'} onClose={() => setToast(null)} sx={{ width: '100%' }}>
          {toast?.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};
