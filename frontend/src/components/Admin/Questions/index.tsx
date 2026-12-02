import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Box } from '@mui/material';
import { questionService } from '../../../services/questionService';
import { categoryService } from '../../../services/categoryService';
import { companyService } from '../../../services/companyService';
import { userService } from '../../../services/userService';
import type { Category, Company, ContentBlock, Question, User } from '../../../types';
import { ConfirmDialog } from '../../ui';
import { plural } from '../../../utils/difficulty';
import { SectionHeader } from '../common';
import { QuestionsToolbar } from './QuestionsToolbar';
import { QuestionsTable } from './QuestionsTable';
import { QuestionFormDialog } from './QuestionFormDialog';
import {
  EMPTY_QUESTION_FORM,
  ITEMS_PER_PAGE,
  getErrorDetail,
  normalizeCodeBlocks,
} from './utils';
import type { QuestionFormData } from './utils';

export const AdminQuestions: React.FC = () => {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [filteredQuestions, setFilteredQuestions] = useState<Question[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(false);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [contentTab, setContentTab] = useState(0);
  const [formData, setFormData] = useState<QuestionFormData>(EMPTY_QUESTION_FORM);
  const [content, setContent] = useState<ContentBlock[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [sortBy, setSortBy] = useState<string>('updated_at');
  const [sortDir, setSortDir] = useState<string>('desc');

  const [difficulty, setDifficulty] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadQuestions = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await questionService.getQuestions(
        page,
        ITEMS_PER_PAGE,
        undefined, // is_published
        difficulty || undefined,
        sortBy,
        sortDir,
        categoryId || undefined,
        false, // exclude_inactive_categories
      );

      setQuestions(data.items);
      setTotal(data.total);
      setError(null);
    } catch (err) {
      console.error('Failed to load questions:', err);
      setError('Не удалось загрузить вопросы. Попробуйте ещё раз.');
    } finally {
      setIsLoading(false);
    }
  }, [page, difficulty, sortBy, sortDir, categoryId]);

  const loadCategories = useCallback(async () => {
    try {
      setIsLoadingCategories(true);
      const data = await categoryService.getCategories(1, 100, true);
      setCategories(data.items);
    } catch (err) {
      console.error('Failed to load categories:', err);
      setError('Не удалось загрузить категории.');
    } finally {
      setIsLoadingCategories(false);
    }
  }, []);

  const loadCompanies = useCallback(async () => {
    try {
      setIsLoadingCompanies(true);
      const data = await companyService.getCompanies(1, 100);
      setCompanies(data.items);
    } catch (err) {
      console.error('Failed to load companies:', err);
      setError('Не удалось загрузить компании.');
    } finally {
      setIsLoadingCompanies(false);
    }
  }, []);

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
    loadQuestions();
  }, [loadQuestions]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  useEffect(() => {
    if (debouncedSearch) {
      const filtered = questions.filter(
        (q) =>
          q.title.toLowerCase().includes(debouncedSearch.toLowerCase()) ||
          q.slug.toLowerCase().includes(debouncedSearch.toLowerCase()),
      );
      setFilteredQuestions(filtered);
    } else {
      setFilteredQuestions(questions);
    }
  }, [questions, debouncedSearch]);

  const handleOpenDialog = async (question?: Question) => {
    if (question) {
      try {
        const fullQuestion = await questionService.getQuestion(question.id);

        setEditingQuestion(fullQuestion);
        setFormData({
          title: fullQuestion.title,
          slug: fullQuestion.slug,
          difficulty: fullQuestion.difficulty,
          is_published: fullQuestion.is_published,
          category_id: fullQuestion.category_id || question.category_id || '',
          user_id: fullQuestion.user_id || '',
          company_ids: (fullQuestion.companies ?? []).map((c) => c.id),
        });
        setContent(normalizeCodeBlocks(fullQuestion.content || []));
      } catch (err) {
        console.error('Failed to load question details:', err);
        setEditingQuestion(question);
        setFormData({
          title: question.title,
          slug: question.slug,
          difficulty: question.difficulty,
          is_published: question.is_published,
          category_id: question.category_id || '',
          user_id: question.user_id || '',
          company_ids: (question.companies ?? []).map((c) => c.id),
        });
        setContent(normalizeCodeBlocks(question.content || []));
      }
    } else {
      setEditingQuestion(null);
      setFormData(EMPTY_QUESTION_FORM);
      setContent([]);
    }
    setContentTab(0);
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingQuestion(null);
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

      setSaving(true);
      if (editingQuestion) {
        await questionService.updateQuestion(editingQuestion.id, questionData);
      } else {
        await questionService.createQuestion(questionData);
      }

      handleCloseDialog();
      loadQuestions();
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось сохранить вопрос'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setError(null);
      setDeleting(true);
      await questionService.deleteQuestion(id);
      loadQuestions();
    } catch (err) {
      setError(getErrorDetail(err, 'Не удалось удалить вопрос'));
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleTogglePublished = async (question: Question) => {
    try {
      setUpdatingIds((prev) => new Set(prev).add(question.id));
      setError(null);

      await questionService.updateQuestion(question.id, {
        title: question.title,
        slug: question.slug,
        difficulty: question.difficulty,
        is_published: !question.is_published,
        content: question.content,
        category_id: question.category_id,
        user_id: question.user_id || undefined,
        company_ids: (question.companies ?? []).map((c) => c.id),
      });

      setQuestions((prev) =>
        prev.map((q) => (q.id === question.id ? { ...q, is_published: !q.is_published } : q)),
      );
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
    setDebouncedSearch('');
    setDifficulty('');
    setCategoryId('');
    setSortBy('updated_at');
    setSortDir('desc');
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearch('');
    setDebouncedSearch('');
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

      {error && !openDialog && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <QuestionsTable
        questions={filteredQuestions}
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
        hasSearch={Boolean(debouncedSearch)}
        onClearSearch={handleClearSearch}
        onAdd={() => handleOpenDialog()}
      />

      <QuestionFormDialog
        open={openDialog}
        isEditing={Boolean(editingQuestion)}
        formData={formData}
        onFormChange={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
        content={content}
        onContentChange={setContent}
        contentTab={contentTab}
        onContentTabChange={setContentTab}
        categories={categories}
        companies={companies}
        users={users}
        isLoadingCategories={isLoadingCategories}
        isLoadingCompanies={isLoadingCompanies}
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
