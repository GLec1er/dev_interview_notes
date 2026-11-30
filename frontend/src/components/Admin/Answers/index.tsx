import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { questionService } from '../../../services/questionService';
import { answerService } from '../../../services/answerService';
import type { Answer, AnswerCreate, ContentBlock, Question } from '../../../types';
import { CategoryChip, ConfirmDialog, DifficultyChip } from '../../ui';
import { plural } from '../../../utils/difficulty';
import { SectionHeader } from '../common';
import { getErrorDetail } from '../Questions/utils';
import { QuestionPicker } from './QuestionPicker';
import { AnswersTable } from './AnswersTable';
import { AnswerFormDialog } from './AnswerFormDialog';

export const AdminAnswers: React.FC = () => {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('');
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingAnswers, setIsLoadingAnswers] = useState(false);
  const [isLoadingAnswerDetail, setIsLoadingAnswerDetail] = useState(false);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingAnswer, setEditingAnswer] = useState<Answer | null>(null);
  const [contentTab, setContentTab] = useState(0);
  const [content, setContent] = useState<ContentBlock[]>([]);
  const [jsonContent, setJsonContent] = useState<string>('[]');
  const [isPublished, setIsPublished] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Answer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadQuestions = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await questionService.getQuestions(1, 1000000);
      setQuestions(data.items);
      setError(null);
    } catch (err) {
      console.error('Failed to load questions:', err);
      setError('Не удалось загрузить вопросы');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadAnswers = useCallback(async () => {
    if (!selectedQuestionId) return;
    try {
      setIsLoadingAnswers(true);
      const data = await answerService.getAnswers(selectedQuestionId);
      setAnswers(data);
      setError(null);
    } catch (err) {
      console.error('Failed to load answers:', err);
      setError('Не удалось загрузить ответы');
    } finally {
      setIsLoadingAnswers(false);
    }
  }, [selectedQuestionId]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  useEffect(() => {
    if (selectedQuestionId) {
      loadAnswers();
    }
  }, [selectedQuestionId, loadAnswers]);

  // Визуальный редактор — источник истины, JSON-вкладка показывает его снимок.
  useEffect(() => {
    if (contentTab === 0 && content.length > 0) {
      try {
        setJsonContent(JSON.stringify(content, null, 2));
      } catch (err) {
        console.error('Error converting content to JSON:', err);
      }
    }
  }, [content, contentTab]);

  const handleOpenDialog = async (answer?: Answer) => {
    if (answer) {
      try {
        setIsLoadingAnswerDetail(true);

        const fullAnswer = await answerService.getAnswer(selectedQuestionId, answer.id);
        setEditingAnswer(fullAnswer);

        const normalizedContent = fullAnswer.content || [];
        setContent(normalizedContent);
        setJsonContent(JSON.stringify(normalizedContent, null, 2));
        setIsPublished(fullAnswer.is_published || false);
      } catch (err) {
        console.error('Failed to load answer details:', err);
        setError('Не удалось загрузить ответ, показаны данные из списка.');

        setEditingAnswer(answer);
        const normalizedContent = answer.content || [];
        setContent(normalizedContent);
        setJsonContent(JSON.stringify(normalizedContent, null, 2));
        setIsPublished(answer.is_published || false);
      } finally {
        setIsLoadingAnswerDetail(false);
      }
    } else {
      setEditingAnswer(null);
      setContent([]);
      setJsonContent('[]');
      setIsPublished(false);
    }
    setContentTab(0);
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingAnswer(null);
    setContent([]);
    setJsonContent('[]');
    setIsPublished(false);
    setError(null);
  };

  const handleSave = async () => {
    if (!selectedQuestionId) {
      setError('Сначала выберите вопрос');
      return;
    }

    try {
      setError(null);

      let contentToSave = content;

      if (contentTab === 1) {
        try {
          contentToSave = JSON.parse(jsonContent);
          if (!Array.isArray(contentToSave)) {
            throw new Error('содержимое должно быть JSON-массивом');
          }
        } catch (err) {
          setError('Некорректный JSON: ' + (err as Error).message);
          return;
        }
      }

      if (contentToSave.length === 0) {
        setError('Содержимое не может быть пустым');
        return;
      }

      // AnswerUpdate не описывает is_published, но API его принимает.
      const payload: AnswerCreate = { content: contentToSave, is_published: isPublished };
      setSaving(true);
      if (editingAnswer) {
        await answerService.updateAnswer(selectedQuestionId, editingAnswer.id, payload);
      } else {
        await answerService.createAnswer(selectedQuestionId, payload);
      }
      handleCloseDialog();
      loadAnswers();
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось сохранить ответ'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (answerId: string) => {
    if (!selectedQuestionId) return;
    try {
      setError(null);
      setDeleting(true);
      await answerService.deleteAnswer(selectedQuestionId, answerId);
      loadAnswers();
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось удалить ответ'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleTogglePublished = async (answer: Answer) => {
    try {
      setUpdatingIds((prev) => new Set(prev).add(answer.id));
      setError(null);

      const payload: AnswerCreate = { content: answer.content, is_published: !answer.is_published };
      await answerService.updateAnswer(selectedQuestionId, answer.id, payload);

      setAnswers((prev) =>
        prev.map((ans) => (ans.id === answer.id ? { ...ans, is_published: !ans.is_published } : ans)),
      );
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось изменить статус ответа'));
    } finally {
      setUpdatingIds((prev) => {
        const newSet = new Set(prev);
        newSet.delete(answer.id);
        return newSet;
      });
    }
  };

  const selectedQuestion = questions.find((q) => q.id === selectedQuestionId);

  return (
    <Box>
      <SectionHeader
        title="Ответы"
        count={
          selectedQuestion
            ? `${answers.length} ${plural(answers.length, ['ответ', 'ответа', 'ответов'])} на выбранный вопрос`
            : 'Выберите вопрос, чтобы управлять ответами'
        }
      />

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        sx={{ mb: 2 }}
      >
        <QuestionPicker
          questions={questions}
          value={selectedQuestion ?? null}
          loading={isLoading}
          onChange={setSelectedQuestionId}
        />
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => handleOpenDialog()}
          disabled={!selectedQuestion}
          sx={{ minHeight: 36, flexShrink: 0 }}
        >
          Добавить ответ
        </Button>
      </Stack>

      {selectedQuestion && (
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
          <DifficultyChip difficulty={selectedQuestion.difficulty} />
          {selectedQuestion.category?.name && <CategoryChip name={selectedQuestion.category.name} />}
          <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
            {selectedQuestion.slug}
          </Typography>
        </Stack>
      )}

      {error && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <AnswersTable
        hasQuestion={Boolean(selectedQuestion)}
        answers={answers}
        isLoading={isLoadingAnswers || (isLoading && !selectedQuestionId)}
        updatingIds={updatingIds}
        onTogglePublished={handleTogglePublished}
        onEdit={(answer) => handleOpenDialog(answer)}
        onDelete={setDeleteTarget}
        onAdd={() => handleOpenDialog()}
      />

      <AnswerFormDialog
        open={openDialog}
        isEditing={Boolean(editingAnswer)}
        isLoadingDetail={isLoadingAnswerDetail}
        isPublished={isPublished}
        onPublishedChange={setIsPublished}
        contentTab={contentTab}
        onContentTabChange={setContentTab}
        content={content}
        onContentChange={setContent}
        jsonContent={jsonContent}
        onJsonContentChange={setJsonContent}
        error={error}
        onErrorClose={() => setError(null)}
        saving={saving}
        onClose={handleCloseDialog}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить ответ?"
        description="Ответ будет удалён без возможности восстановления."
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
