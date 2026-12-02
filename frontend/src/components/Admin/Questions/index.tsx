import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Alert, Box } from '@mui/material';
import { useCategories, useQuestionById, useQuestionList } from '../../../queries/questions';
import { ADMIN_PAGE_SIZES, useDebouncedValue, useDeleteQuestion, useSaveQuestion } from '../../../queries/admin';
import { keys } from '../../../queries/keys';
import { userService } from '../../../services/userService';
import type { ContentBlock, Question, QuestionCompany, User } from '../../../types';
import { ConfirmDialog } from '../../ui';
import { plural } from '../../../utils/difficulty';
import { SectionHeader } from '../common';
import { QuestionsToolbar } from './QuestionsToolbar';
import { QuestionsTable } from './QuestionsTable';
import { QuestionFormDialog } from './QuestionFormDialog';
import {
  EMPTY_QUESTION_FORM,
  getErrorDetail,
  normalizeCodeBlocks,
} from './utils';
import type { QuestionFormData } from './utils';

export const AdminQuestions: React.FC = () => {
  const queryClient = useQueryClient();
  const saveQuestion = useSaveQuestion();
  const deleteQuestion = useDeleteQuestion();
  const [users, setUsers] = useState<User[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const populatedId = useRef<string | null>(null);
  const [contentTab, setContentTab] = useState(0);
  const [formData, setFormData] = useState<QuestionFormData>(EMPTY_QUESTION_FORM);
  const [content, setContent] = useState<ContentBlock[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);

  const [page, setPage] = useState(1);

  const [pageSize, setPageSize] = useState(ADMIN_PAGE_SIZES[0]);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [searchForPage, setSearchForPage] = useState(debouncedSearch);
  if (searchForPage !== debouncedSearch) {
    setSearchForPage(debouncedSearch);
    setPage(1);
  }

  const [sortBy, setSortBy] = useState<string>('updated_at');
  const [sortDir, setSortDir] = useState<string>('desc');

  const [difficulty, setDifficulty] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');

  const listQuery = useQuestionList({
    page,
    limit: pageSize,
    q: debouncedSearch,
    difficulty,
    categoryId,
    sortBy,
    sortDir,
    excludeInactiveCategories: false,
  });
  const categoriesQuery = useCategories({ includeInactive: true });
  const categories = categoriesQuery.data ?? [];
  const isLoadingCategories = categoriesQuery.isPending;
  const questions = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const isLoading = listQuery.isPending;
  const loadError = listQuery.isError ? 'Не удалось загрузить вопросы. Попробуйте ещё раз.' : null;
  const saving = saveQuestion.isPending;
  const deleting = deleteQuestion.isPending;

  const fullQuestionQuery = useQuestionById(editingId ?? undefined);
  const fullQuestion = fullQuestionQuery.data;

  // Форма заполняется ровно один раз на открытие: повторная загрузка не затирает правки.
  useEffect(() => {
    if (!fullQuestion || populatedId.current === fullQuestion.id) return;
    populatedId.current = fullQuestion.id;
    setFormData({
      title: fullQuestion.title,
      slug: fullQuestion.slug,
      difficulty: fullQuestion.difficulty,
      is_published: fullQuestion.is_published,
      category_id: fullQuestion.category_id || fullQuestion.category?.id || '',
      user_id: fullQuestion.user_id || '',
      company_ids: (fullQuestion.companies ?? []).map((c) => c.id),
    });
    setContent(normalizeCodeBlocks(fullQuestion.content || []));
  }, [fullQuestion]);

  const loadUsers = useCallback(async () => {
    try {
      setIsLoadingUsers(true);
      const data = await userService.getUsers(1, 100);
      setUsers(data.items);
    } catch (err) {
      console.error('Failed to load users:', err);
      setError('Не удалось загрузить пользователей.');
    } finally {
      setIsLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleOpenDialog = (question?: Question) => {
    populatedId.current = null;
    setFormData(EMPTY_QUESTION_FORM);
    setContent([]);
    if (question) {
      // Всегда грузим полный вопрос заново: в списке нет content, фолбэка на него нет.
      queryClient.removeQueries({ queryKey: keys.questions.byId(question.id) });
      setEditingId(question.id);
    } else {
      setEditingId(null);
    }
    setContentTab(0);
    setError(null);
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingId(null);
    populatedId.current = null;
    setContent([]);
    setError(null);
  };

  const handleSave = async () => {
    try {
      setError(null);

      if (!formData.category_id) {
        setError('Выберите категорию');
        return;
      }

      if (!formData.title.trim()) {
        setError('Укажите название');
        return;
      }

      if (!formData.slug.trim()) {
        setError('Укажите slug');
        return;
      }

      const questionData = {
        title: formData.title,
        slug: formData.slug,
        difficulty: formData.difficulty,
        is_published: formData.is_published,
        content: content,
        category_id: formData.category_id,
        user_id: formData.user_id || undefined,
        company_ids: formData.company_ids,
      };

      await saveQuestion.mutateAsync({ id: editingId ?? undefined, data: questionData });

      handleCloseDialog();
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось сохранить вопрос'));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setError(null);
      await deleteQuestion.mutateAsync(id);
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось удалить вопрос'));
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleTogglePublished = async (question: Question) => {
    try {
      setUpdatingIds((prev) => new Set(prev).add(question.id));
      setError(null);

      // Только флаг публикации (+ category_id, обязательное поле схемы): content из списка не отправляем.
      await saveQuestion.mutateAsync({
        id: question.id,
        data: { is_published: !question.is_published, category_id: question.category_id ?? question.category?.id },
      });
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось изменить статус вопроса'));
    } finally {
      setUpdatingIds((prev) => {
        const newSet = new Set(prev);
        newSet.delete(question.id);
        return newSet;
      });
    }
  };

  const handleSort = (field: string) => {
    const isAsc = sortBy === field && sortDir === 'asc';
    setSortDir(isAsc ? 'desc' : 'asc');
    setSortBy(field);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch('');
    setDifficulty('');
    setCategoryId('');
    setSortBy('updated_at');
    setSortDir('desc');
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearch('');
  };

  return (
    <Box>
      <SectionHeader title="Вопросы" count={`${total} ${plural(total, ['вопрос', 'вопроса', 'вопросов'])}`} />

      <QuestionsToolbar
        search={search}
        onSearchChange={setSearch}
        difficulty={difficulty}
        onDifficultyChange={(value) => {
          setDifficulty(value);
          setPage(1);
        }}
        categoryId={categoryId}
        onCategoryChange={(value) => {
          setCategoryId(value);
          setPage(1);
        }}
        categories={categories}
        isLoadingCategories={isLoadingCategories}
        canReset={Boolean(search || difficulty || categoryId)}
        onReset={handleResetFilters}
        onAdd={() => handleOpenDialog()}
      />

      {(error || loadError) && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error ?? loadError}
        </Alert>
      )}

      <QuestionsTable
        questions={questions}
        categories={categories}
        isLoading={isLoading}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={handleSort}
        updatingIds={updatingIds}
        onTogglePublished={handleTogglePublished}
        onEdit={(question) => handleOpenDialog(question)}
        onDelete={setDeleteTarget}
        total={total}
        page={page}
        onPageChange={setPage}
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        hasSearch={Boolean(debouncedSearch)}
        onClearSearch={handleClearSearch}
        onAdd={() => handleOpenDialog()}
      />

      <QuestionFormDialog
        open={openDialog}
        isEditing={Boolean(editingId)}
        loadingQuestion={Boolean(editingId) && fullQuestionQuery.isPending}
        loadFailed={Boolean(editingId) && fullQuestionQuery.isError}
        onRetry={() => void fullQuestionQuery.refetch()}
        formData={formData}
        onFormChange={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
        content={content}
        onContentChange={setContent}
        contentTab={contentTab}
        onContentTabChange={setContentTab}
        categories={categories}
        linkedCompanies={(fullQuestion?.companies ?? []) as QuestionCompany[]}
        users={users}
        isLoadingCategories={isLoadingCategories}
        isLoadingUsers={isLoadingUsers}
        error={error}
        onErrorClose={() => setError(null)}
        saving={saving}
        onClose={handleCloseDialog}
        onSave={handleSave}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить вопрос?"
        description={
          deleteTarget
            ? `Вопрос «${deleteTarget.title}» будет удалён без возможности восстановления.`
            : undefined
        }
        confirmText="Удалить"
        danger
        loading={deleting}
        onConfirm={() => deleteTarget && handleDelete(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
};
