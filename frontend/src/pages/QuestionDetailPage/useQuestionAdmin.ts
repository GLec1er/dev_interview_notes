import { useState } from 'react';
import { questionService } from '../../services/questionService';
import { answerService } from '../../services/answerService';
import type { Answer, ContentBlock, Question } from '../../types';
import type { Difficulty } from '../../utils/difficulty';
import { getErrorDetail, normalizeCodeBlocks, slugify } from './utils';
import type { Notify } from './utils';

export interface QuestionFormData {
  title: string;
  slug: string;
  difficulty: Difficulty;
  is_published: boolean;
  category_id: string;
}

const EMPTY_FORM: QuestionFormData = {
  title: '',
  slug: '',
  difficulty: 'easy',
  is_published: true,
  category_id: '',
};

interface Params {
  question: Question | null;
  isAdmin: boolean;
  notify: Notify;
  /** Вопрос сохранён; slug мог измениться */
  onQuestionSaved: (slug: string) => void;
  onQuestionDeleted: () => void;
  onAnswersChanged: () => void;
}

export const useQuestionAdmin = ({
  question,
  isAdmin,
  notify,
  onQuestionSaved,
  onQuestionDeleted,
  onAnswersChanged,
}: Params) => {
  const questionId = question?.id;
  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);
  const [questionForm, setQuestionForm] = useState<QuestionFormData>(EMPTY_FORM);
  const [questionContent, setQuestionContent] = useState<ContentBlock[]>([]);
  const [questionTab, setQuestionTab] = useState(0);
  const [isSavingQuestion, setIsSavingQuestion] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);

  const [questionDeleteOpen, setQuestionDeleteOpen] = useState(false);
  const [isDeletingQuestion, setIsDeletingQuestion] = useState(false);

  const [answerDialog, setAnswerDialog] = useState<{ mode: 'add' | 'edit'; answerId?: string } | null>(null);
  const [answerContent, setAnswerContent] = useState<ContentBlock[]>([]);
  const [answerIsPublished, setAnswerIsPublished] = useState(true);
  const [isSavingAnswer, setIsSavingAnswer] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);

  const [answerToDelete, setAnswerToDelete] = useState<string | null>(null);
  const [isDeletingAnswer, setIsDeletingAnswer] = useState(false);

  const openQuestionEdit = () => {
    if (!question || !isAdmin) return;
    setQuestionForm({
      title: question.title,
      slug: question.slug,
      difficulty: question.difficulty,
      is_published: question.is_published,
      category_id: question.category_id || '',
    });
    setQuestionContent(normalizeCodeBlocks(question.content));
    setQuestionTab(0);
    setQuestionError(null);
    setQuestionDialogOpen(true);
  };

  const closeQuestionEdit = () => {
    setQuestionDialogOpen(false);
    setQuestionForm(EMPTY_FORM);
    setQuestionContent([]);
    setQuestionError(null);
  };

  const changeQuestionTitle = (title: string) => {
    setQuestionForm((prev) => ({ ...prev, title, slug: slugify(title) }));
  };

  const saveQuestion = async () => {
    if (!questionId || !question || !isAdmin) return;

    if (!questionForm.category_id) {
      setQuestionError('Пожалуйста, выберите категорию');
      return;
    }
    if (!questionForm.title.trim()) {
      setQuestionError('Название вопроса обязательно');
      return;
    }
    if (!questionForm.slug.trim()) {
      setQuestionError('URL-адрес вопроса обязателен');
      return;
    }

    try {
      setIsSavingQuestion(true);
      setQuestionError(null);
      const saved = await questionService.updateQuestion(questionId, {
        title: questionForm.title,
        slug: questionForm.slug,
        difficulty: questionForm.difficulty,
        is_published: questionForm.is_published,
        content: questionContent,
        category_id: questionForm.category_id,
      });
      closeQuestionEdit();
      onQuestionSaved(saved?.slug || questionForm.slug);
      notify('Вопрос успешно обновлен');
    } catch (err) {
      setQuestionError(getErrorDetail(err, 'Не удалось сохранить вопрос'));
      console.error('Failed to save question:', err);
    } finally {
      setIsSavingQuestion(false);
    }
  };

  const deleteQuestion = async () => {
    if (!questionId || !isAdmin) return;
    try {
      setIsDeletingQuestion(true);
      await questionService.deleteQuestion(questionId);
      notify('Вопрос успешно удален');
      onQuestionDeleted();
    } catch (err) {
      console.error('Failed to delete question:', err);
      notify('Ошибка при удалении вопроса', 'error');
    } finally {
      setIsDeletingQuestion(false);
      setQuestionDeleteOpen(false);
    }
  };

  const openAnswerAdd = () => {
    if (!isAdmin || !questionId) return;
    setAnswerContent([]);
    setAnswerIsPublished(true);
    setAnswerError(null);
    setAnswerDialog({ mode: 'add' });
  };

  const openAnswerEdit = (answer: Answer) => {
    if (!isAdmin) return;
    setAnswerContent(normalizeCodeBlocks(answer.content));
    setAnswerIsPublished(answer.is_published ?? true);
    setAnswerError(null);
    setAnswerDialog({ mode: 'edit', answerId: answer.id });
  };

  const closeAnswerDialog = () => {
    setAnswerDialog(null);
    setAnswerContent([]);
    setAnswerIsPublished(true);
    setAnswerError(null);
  };

  const saveAnswer = async () => {
    if (!questionId || !isAdmin || !answerDialog) return;

    if (answerContent.length === 0) {
      setAnswerError('Содержание ответа не может быть пустым');
      return;
    }

    try {
      setIsSavingAnswer(true);
      setAnswerError(null);
      const answerData = { content: answerContent, is_published: answerIsPublished };

      if (answerDialog.mode === 'edit' && answerDialog.answerId) {
        await answerService.updateAnswer(questionId, answerDialog.answerId, answerData);
        notify('Ответ успешно обновлен');
      } else {
        await answerService.createAnswer(questionId, answerData);
        notify('Ответ успешно добавлен');
      }
      closeAnswerDialog();
      onAnswersChanged();
    } catch (err) {
      setAnswerError(getErrorDetail(err, 'Не удалось сохранить ответ'));
      console.error('Failed to save answer:', err);
    } finally {
      setIsSavingAnswer(false);
    }
  };

  const openAnswerDelete = (answerId: string) => {
    if (!isAdmin) return;
    setAnswerToDelete(answerId);
  };

  const deleteAnswer = async () => {
    if (!answerToDelete || !isAdmin || !questionId) return;
    try {
      setIsDeletingAnswer(true);
      await answerService.deleteAnswer(questionId, answerToDelete);
      onAnswersChanged();
      notify('Ответ успешно удален');
    } catch (err) {
      console.error('Failed to delete answer:', err);
      notify('Ошибка при удалении ответа', 'error');
    } finally {
      setIsDeletingAnswer(false);
      setAnswerToDelete(null);
    }
  };

  return {
    openQuestionEdit,
    openQuestionDelete: () => setQuestionDeleteOpen(true),
    openAnswerAdd,
    openAnswerEdit,
    openAnswerDelete,
    questionEdit: {
      open: questionDialogOpen,
      form: questionForm,
      setForm: setQuestionForm,
      onTitleChange: changeQuestionTitle,
      content: questionContent,
      setContent: setQuestionContent,
      tab: questionTab,
      setTab: setQuestionTab,
      saving: isSavingQuestion,
      error: questionError,
      clearError: () => setQuestionError(null),
      onClose: closeQuestionEdit,
      onSave: saveQuestion,
    },
    questionDelete: {
      open: questionDeleteOpen,
      loading: isDeletingQuestion,
      onClose: () => setQuestionDeleteOpen(false),
      onConfirm: deleteQuestion,
    },
    answerEdit: {
      open: answerDialog !== null,
      mode: answerDialog?.mode ?? 'add',
      content: answerContent,
      setContent: setAnswerContent,
      saving: isSavingAnswer,
      error: answerError,
      clearError: () => setAnswerError(null),
      onClose: closeAnswerDialog,
      onSave: saveAnswer,
    },
    answerDelete: {
      open: answerToDelete !== null,
      loading: isDeletingAnswer,
      onClose: () => setAnswerToDelete(null),
      onConfirm: deleteAnswer,
    },
  };
};
