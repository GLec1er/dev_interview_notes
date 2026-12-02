import { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Container, IconButton, Snackbar, Stack } from '@mui/material';
import {
  Add as AddIcon,
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  KeyboardArrowUp as ScrollTopIcon,
} from '@mui/icons-material';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useAuth } from '../../context/auth-context';
import { keys } from '../../queries/keys';
import { useProgress, useToggleCompleted, useToggleFavorite } from '../../queries/progress';
import { isUuid, useCategories, useQuestionDetail } from '../../queries/questions';
import { ContentRendererQuestion } from '../../components/ContentRendererQuestion';
import { ConfirmDialog, PageHeader } from '../../components/ui';
import { layout, useTokens } from '../../theme/tokens';
import { AdminMenu } from './AdminMenu';
import { AnswersSection } from './AnswersSection';
import { AnswerDialog, QuestionEditDialog } from './EditDialogs';
import { DesktopActions, MobileActionBar } from './QuestionActions';
import { QuestionHeader } from './QuestionHeader';
import { useQuestionAdmin } from './useQuestionAdmin';
import type { Notify, Severity } from './utils';

export const QuestionDetailPage = () => {
  // Параметр маршрута: slug (или id в старых ссылках).
  const { questionId } = useParams<{ questionId: string }>();
  // Новый ключ при переходе к другому вопросу сбрасывает всё локальное состояние страницы.
  return <QuestionDetailView key={questionId} slugOrId={questionId} />;
};

const QuestionDetailView = ({ slugOrId }: { slugOrId?: string }) => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, isAuthenticated } = useAuth();
  const { c } = useTokens();
  const isAdmin = Boolean(user?.is_admin);

  const detail = useQuestionDetail(slugOrId);
  const question = detail.data ?? null;
  const answers = question?.answers ?? [];
  const categories = useCategories({ includeInactive: true }).data ?? [];
  const category = question?.category ?? categories.find((cat) => cat.id === question?.category_id) ?? null;
  const prevSlug = question?.prev_slug ?? question?.prev_id ?? null;
  const nextSlug = question?.next_slug ?? question?.next_id ?? null;
  const error = !detail.isError
    ? null
    : isAxiosError(detail.error) && detail.error.response?.status === 404
      ? 'Вопрос не найден'
      : 'Не удалось загрузить вопрос';

  const progress = useProgress();
  const toggleCompleted = useToggleCompleted();
  const toggleFavorite = useToggleFavorite();
  const isCompleted = question ? progress.completed.has(question.id) : false;
  const isBookmarked = question ? progress.favorites.has(question.id) : false;

  const [toast, setToast] = useState<{ message: string; severity: Severity } | null>(null);
  const notify = useCallback<Notify>((message, severity = 'success') => setToast({ message, severity }), []);

  const [expandedSolutions, setExpandedSolutions] = useState<number[]>([0]);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const admin = useQuestionAdmin({
    question,
    isAdmin,
    notify,
    onQuestionSaved: (slug) => {
      void qc.invalidateQueries({ queryKey: keys.questions.all });
      // slug мог измениться: старый адрес больше не откроется
      if (slug && slug !== question?.slug) navigate(`/questions/${slug}`, { replace: true });
    },
    onQuestionDeleted: () => {
      navigate('/questions');
      // Открытую карточку не перезапрашиваем (она уже удалена): помечаем устаревшими, перезагрузятся при показе.
      void qc.invalidateQueries({ queryKey: keys.questions.all, refetchType: 'none' });
      void qc.invalidateQueries({ queryKey: keys.stats, refetchType: 'none' });
    },
    onAnswersChanged: () => void qc.invalidateQueries({ queryKey: keys.questions.all }),
  });

  useEffect(() => {
    const handleScroll = () => setShowScrollTop(window.scrollY > 400);
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Старая ссылка по id: заменяем адрес на канонический slug.
  useEffect(() => {
    if (slugOrId && question?.slug && isUuid(slugOrId) && question.slug !== slugOrId) {
      navigate(`/questions/${question.slug}`, { replace: true });
    }
  }, [slugOrId, question?.slug, navigate]);

  const handleSolutionToggle = (index: number) => {
    setExpandedSolutions((prev) => (prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]));
  };

  const handleBookmarkToggle = () => {
    if (!question) return;
    const on = !isBookmarked;
    toggleFavorite.mutate(
      { id: question.id, on },
      {
        onSuccess: () => notify(on ? 'Добавлено в избранное' : 'Удалено из избранного'),
        onError: (err) => {
          console.error('Failed to toggle favorite:', err);
          notify('Ошибка при обновлении избранного', 'error');
        },
      },
    );
  };

  const handleToggleCompletion = () => {
    if (!question) return;
    const on = !isCompleted;
    toggleCompleted.mutate(
      { id: question.id, on },
      {
        onSuccess: () => notify(on ? 'Вопрос отмечен как выполненный' : 'Отметка выполнения удалена'),
        onError: (err) => {
          console.error('Failed to toggle completion:', err);
          notify('Ошибка при обновлении статуса', 'error');
        },
      },
    );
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

  if (detail.isPending) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  if (!question) {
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
    // Статус прохождения ещё не загружен: нажатие не имело бы смысла
    completionLoading: isAuthenticated && !progress.isSuccess,
    onToggleCompletion: handleToggleCompletion,
    isBookmarked,
    onToggleBookmark: handleBookmarkToggle,
    onShare: handleShareQuestion,
    hasNext: Boolean(nextSlug),
    onNext: () => nextSlug && navigate(`/questions/${nextSlug}`),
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
            onRetry={() => void detail.refetch()}
            expanded={expandedSolutions}
            onToggle={handleSolutionToggle}
            isAdmin={isAdmin}
            onAdd={admin.openAnswerAdd}
            onEdit={admin.openAnswerEdit}
            onDelete={admin.openAnswerDelete}
          />

          {(prevSlug || nextSlug) && (
            <Stack
              component="nav"
              aria-label="Соседние вопросы"
              direction="row"
              justifyContent="space-between"
              sx={{ mt: 4, pt: 2, borderTop: `1px solid ${c.border}` }}
            >
              {prevSlug ? (
                <Button component={RouterLink} to={`/questions/${prevSlug}`} color="inherit" startIcon={<ArrowBackIcon />}>
                  Предыдущий
                </Button>
              ) : (
                <span />
              )}
              {nextSlug && (
                <Button component={RouterLink} to={`/questions/${nextSlug}`} color="inherit" endIcon={<ArrowForwardIcon />}>
                  Следующий
                </Button>
              )}
            </Stack>
          )}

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
