import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Container,
  FormControl,
  InputLabel,
  List,
  ListItemButton,
  ListItemText,
  LinearProgress,
  MenuItem,
  Pagination,
  Select,
  Skeleton,
  Stack,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { AddOutlined, ErrorOutlineOutlined, QuizOutlined, SearchOffOutlined } from '@mui/icons-material';
import { useQueryClient } from '@tanstack/react-query';
import { keys } from '../../queries/keys';
import { useCompletionStats } from '../../queries/progress';
import { useCategories, useQuestionList } from '../../queries/questions';
import { useAuth } from '../../context/auth-context';
import type { Question } from '../../types';
import { EmptyState, FilterBar, PageHeader, SearchInput } from '../../components/ui';
import { radius, useTokens, wideFrame } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import { ProgressStrip } from './ProgressStrip';
import { DEFAULT_SORT_BY, DEFAULT_SORT_DIR, QuestionsFilters } from './QuestionsFilters';
import { QuestionListItem } from './QuestionListItem';
import { CreateQuestionDialog } from './CreateQuestionDialog';

const LIMITS = [5, 10, 20, 50];
const DEFAULT_LIMIT = 10;
const QUESTION_FORMS: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

const NO_COUNTS = { easy: 0, medium: 0, hard: 0 };

export const QuestionsPage = () => {
  const { user } = useAuth();
  const theme = useTheme();
  const { c, mode } = useTokens();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [searchParams, setSearchParams] = useSearchParams();

  const qc = useQueryClient();
  const categoriesQuery = useCategories({ includeInactive: true });
  const categories = useMemo(() => (categoriesQuery.data ?? []).filter((cat) => cat.is_active), [categoriesQuery.data]);
  const isLoadingCategories = categoriesQuery.isPending;

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [difficulty, setDifficulty] = useState<string>('');
  const [isCompletedFilter, setIsCompletedFilter] = useState<boolean | undefined>(undefined);
  const [sortBy, setSortBy] = useState<string>(DEFAULT_SORT_BY);
  const [sortDir, setSortDir] = useState<string>(DEFAULT_SORT_DIR);
  const [openDialog, setOpenDialog] = useState(false);

  // Категория хранится в URL как slug (?category=python), API ждёт id.
  const categorySlug = searchParams.get('category') ?? '';
  const categoryId = useMemo(
    () => (categorySlug ? (categories.find((cat) => cat.slug === categorySlug)?.id ?? '') : ''),
    [categories, categorySlug],
  );
  const waitingForCategory = Boolean(categorySlug) && isLoadingCategories;
  const unknownCategory = Boolean(categorySlug) && !isLoadingCategories && !categoryId;

  // Неизвестный или неактивный slug иначе молча показал бы все вопросы под видом фильтра.
  useEffect(() => {
    if (!unknownCategory) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('category');
        return next;
      },
      { replace: true },
    );
  }, [unknownCategory, setSearchParams]);

  useEffect(() => {
    const query = search.trim();
    if (query === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

  const statsQuery = useCompletionStats();
  const completion = statsQuery.data
    ? { completed: statsQuery.data.total_completed, total: statsQuery.data.total, percentage: statsQuery.data.overall_percentage }
    : null;

  // Всегда показываем только опубликованные вопросы; поиск, сортировка и счётчики сложности считает сервер.
  const baseFilters = {
    q: debouncedSearch,
    difficulty,
    categoryId,
    sortBy,
    sortDir,
    published: true,
    excludeInactiveCategories: true,
  };
  const list = useQuestionList({ ...baseFilters, page, limit, isCompleted: isCompletedFilter }, !waitingForCategory);

  // «Следующий вопрос»: первый невыполненный при тех же фильтрах (без фильтра «сложность» учитывается как есть).
  const nextEnabled = !waitingForCategory && isCompletedFilter !== true;
  const nextQuery = useQuestionList({ ...baseFilters, page: 1, limit: 1, isCompleted: false }, nextEnabled);
  const nextQuestion = nextEnabled ? (nextQuery.data?.items[0] ?? null) : null;
  const nextLoading = nextEnabled && (nextQuery.isPending || nextQuery.isPlaceholderData);

  const result = list.data;
  const failed = list.isError;
  const isLoading = waitingForCategory || list.isPending || list.isPlaceholderData;
  const total = result?.total ?? 0;
  const totalPages = Math.ceil(total / limit);
  const counts = result?.facets?.difficulty ?? NO_COUNTS;

  const visibleQuestions = result?.items ?? [];

  const setCategoryParam = (slug: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (slug) next.set('category', slug);
        else next.delete('category');
        return next;
      },
      { replace: true },
    );
  };

  const handleCategoryChange = (id: string) => {
    setCategoryParam(categories.find((cat) => cat.id === id)?.slug ?? '');
    setPage(1);
  };

  const handleDifficultyChange = (value: string) => {
    setDifficulty(value);
    setPage(1);
  };

  const handleCompletionFilterSelect = (filter: boolean | undefined) => {
    setIsCompletedFilter(filter);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setDifficulty('');
    setCategoryParam('');
    setIsCompletedFilter(undefined);
    setPage(1);
    setSortBy(DEFAULT_SORT_BY);
    setSortDir(DEFAULT_SORT_DIR);
  };

  const handleQuestionCreated = () => {
    void qc.invalidateQueries({ queryKey: keys.questions.all });
    void qc.invalidateQueries({ queryKey: keys.stats });
    void qc.invalidateQueries({ queryKey: ['categories'] });
  };

  const isSortChanged = sortBy !== DEFAULT_SORT_BY || sortDir !== DEFAULT_SORT_DIR;
  const activeCount = [Boolean(categorySlug), Boolean(difficulty), isCompletedFilter !== undefined, isSortChanged].filter(
    Boolean,
  ).length;
  const hasAnyFilter = activeCount > 0 || Boolean(debouncedSearch);

  const description = isLoading && !result
    ? 'Обновляем список вопросов…'
    : result
    ? hasAnyFilter && !isLoading
      ? `Найдено ${total} ${plural(total, QUESTION_FORMS)}`
      : `${total} ${plural(total, QUESTION_FORMS)} для подготовки к собеседованиям`
    : 'Вопросы для подготовки к собеседованиям';

  const getCategoryName = (question: Question) =>
    categories.find((cat) => cat.id === question.category_id)?.name ?? question.category?.name ?? null;

  const renderList = () => {
    if (isLoading && (!result || result.items.length === 0)) {
      return (
        <Stack spacing={1.25}>
          {Array.from({ length: Math.max(1, Math.min(limit, result?.items.length || 6)) }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: `${radius.lg}px` }} />
          ))}
        </Stack>
      );
    }

    if (!isLoading && failed) {
      return (
        <EmptyState
          icon={<ErrorOutlineOutlined />}
          title="Не удалось загрузить вопросы"
          description="Проверьте соединение и попробуйте ещё раз."
          action={
            <Button variant="outlined" onClick={() => void list.refetch()}>
              Повторить
            </Button>
          }
        />
      );
    }

    const questionsToRender = visibleQuestions;
    if (!isLoading && questionsToRender.length === 0) {
      return hasAnyFilter ? (
        <EmptyState
          icon={<SearchOffOutlined />}
          title="Ничего не найдено"
          description="Попробуйте изменить запрос или сбросить фильтры."
          action={
            <Button variant="outlined" onClick={handleResetFilters}>
              Сбросить фильтры
            </Button>
          }
        />
      ) : (
        <EmptyState icon={<QuizOutlined />} title="Вопросов пока нет" description="Загляните позже — база пополняется." />
      );
    }

    return (
      <Box>
        {questionsToRender.map((question) => (
          <QuestionListItem
            key={question.id}
            question={question}
            categoryName={getCategoryName(question)}
            currentUserId={user?.id || undefined}
          />
        ))}
      </Box>
    );
  };

  return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <PageHeader
        title="Вопросы"
        actions={
          user?.is_admin ? (
            <Button
              color="secondary"
              variant="contained"
              startIcon={<AddOutlined sx={{ fontSize: 18 }} />}
              onClick={() => setOpenDialog(true)}
            >
              Вопрос
            </Button>
          ) : undefined
        }
      />

      <Box sx={{ display: 'block', '@media (min-width:1024px)': { display: 'grid', gridTemplateColumns: '180px minmax(0,1fr)' }, gap: { md: 2.5, lg: 3.5 }, alignItems: 'start' }}>
        <Box component="aside" aria-label="Фильтры вопросов" sx={{ display: 'none', '@media (min-width:1024px)': { display: 'block' }, position: 'sticky', top: 'calc(var(--app-header-height, 64px) + 16px)', maxHeight: 'calc(100vh - var(--app-header-height, 64px) - 32px)', overflowY: 'auto', minWidth: 0 }}>
          <Box sx={{ pr: 1.5, borderRight: `1px solid ${c.border}` }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1, pb: 1.2 }}>
              <Box component="span" sx={{ fontSize: '.75rem', fontWeight: 700, color: 'text.secondary' }}>Разделы</Box>
            </Stack>
            <Button fullWidth onClick={() => handleCategoryChange('')} aria-pressed={!categoryId} sx={{
              justifyContent: 'flex-start', minHeight: 34, px: 1, mb: .5, borderRadius: 1.5,
              fontWeight: !categoryId ? 700 : 500, color: !categoryId ? c.accent : c.textMuted,
              bgcolor: !categoryId ? c.accentSoft : 'transparent',
              '&:hover': { bgcolor: 'action.hover' },
            }}>
              Все вопросы <Box component="span" sx={{ ml: 'auto', fontSize: '.75rem', color: 'text.secondary' }}>{categories.reduce((n, category) => n + (category.question_count ?? 0), 0)}</Box>
            </Button>
            <List dense disablePadding>
              {categories.map((category) => (
                <ListItemButton key={category.id} selected={category.id === categoryId} aria-pressed={category.id === categoryId} onClick={() => handleCategoryChange(category.id)} sx={{ borderRadius: 1.5, minWidth: 0, minHeight: 34, px: 1, mb: .25, '&.Mui-selected': { bgcolor: c.accentSoft, color: c.accent, '&:hover': { bgcolor: c.accentSoft } } }}>
                  <ListItemText primary={category.name} primaryTypographyProps={{ noWrap: false, sx: { fontSize: '.86rem', lineHeight: 1.25, fontWeight: category.id === categoryId ? 650 : 500, overflowWrap: 'anywhere' } }} />
                  {typeof category.question_count === 'number' && <Box component="span" sx={{ color: category.id === categoryId ? 'text.primary' : 'text.secondary', fontSize: '.75rem', fontWeight: 650, ml: 1 }}>{category.question_count}</Box>}
                </ListItemButton>
              ))}
            </List>
            <Stack spacing={1.5} sx={{ mt: 1, '& .MuiFormControl-root': { width: '100%', minWidth: 0 } }}>
              <QuestionsFilters
                categoryId={categoryId}
                onCategoryChange={handleCategoryChange}
                difficulty={difficulty}
                onDifficultyChange={handleDifficultyChange}
                isCompleted={isCompletedFilter}
                onCompletedChange={handleCompletionFilterSelect}
                sortBy={sortBy}
                onSortByChange={setSortBy}
                sortDir={sortDir}
                onSortDirChange={setSortDir}
                categories={categories}
                isLoadingCategories={isLoadingCategories}
                showCategory={false}
                showSort={false}
              />
            </Stack>
            {hasAnyFilter && <Button size="small" onClick={handleResetFilters} sx={{ mt: 1, ml: .5 }}>Сбросить фильтры</Button>}
          </Box>
        </Box>
        <Stack spacing={2} sx={{ minWidth: 0 }}>
        <Box sx={{
          '& > :first-of-type': { minWidth: 0, flex: 1 },
          '@media (min-width:1024px)': {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, px: 1.5, py: 1.25,
            border: 0, borderRadius: 0, background: 'transparent',
          },
        }}>
        <FilterBar
          desktopLeadingOnly
          leading={<SearchInput value={search} onChange={setSearch} placeholder="Поиск вопросов" />}
          activeCount={activeCount}
          onReset={handleResetFilters}
        >
          <QuestionsFilters
            categoryId={categoryId}
            onCategoryChange={handleCategoryChange}
            difficulty={difficulty}
            onDifficultyChange={handleDifficultyChange}
            isCompleted={isCompletedFilter}
            onCompletedChange={handleCompletionFilterSelect}
            sortBy={sortBy}
            onSortByChange={(value) => {
              setSortBy(value);
              setPage(1);
            }}
            sortDir={sortDir}
            onSortDirChange={(value) => {
              setSortDir(value);
              setPage(1);
            }}
            categories={categories}
            isLoadingCategories={isLoadingCategories}
          />
        </FilterBar>

        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ flexShrink: 0, display: 'none', '@media (min-width:1024px)': { display: 'flex' }, '& .MuiFormControl-root': { minWidth: 152 } }}>
          <QuestionsFilters
            categoryId={categoryId}
            onCategoryChange={handleCategoryChange}
            difficulty={difficulty}
            onDifficultyChange={handleDifficultyChange}
            isCompleted={isCompletedFilter}
            onCompletedChange={handleCompletionFilterSelect}
            sortBy={sortBy}
            onSortByChange={(value) => { setSortBy(value); setPage(1); }}
            sortDir={sortDir}
            onSortDirChange={(value) => { setSortDir(value); setPage(1); }}
            categories={categories}
            isLoadingCategories={isLoadingCategories}
            showCategory={false}
            showDifficulty={false}
            showStatus={false}
          />
        </Stack>
        </Box>

        <Box sx={{ display: 'block', maxWidth: { xs: 220, sm: 240 }, '@media (min-width:1024px)': { display: 'none' } }}>
          <QuestionsFilters categoryId={categoryId} onCategoryChange={handleCategoryChange} difficulty={difficulty} onDifficultyChange={handleDifficultyChange} isCompleted={isCompletedFilter} onCompletedChange={handleCompletionFilterSelect} sortBy={sortBy} onSortByChange={value => { setSortBy(value); setPage(1); }} sortDir={sortDir} onSortDirChange={value => { setSortDir(value); setPage(1); }} categories={categories} isLoadingCategories={isLoadingCategories} showCategory={false} showDifficulty={false} showStatus={false} showSortDirection={false} />
        </Box>

        {nextEnabled && (nextQuestion || nextLoading || isLoading) && <Box aria-busy={isLoading || nextLoading} sx={{ height: 96, boxSizing: 'border-box', px: 2, py: 1.25, display: 'flex', alignItems: 'center', gap: 1.5, border: `1px solid ${c.border}`, borderLeft: `3px solid ${c.accent}`, borderRadius: '6px', bgcolor: c.accentSoft, minWidth: 0 }}>
          <Box sx={{ minWidth: 0, flex: 1 }}><Box sx={{ color: c.accent, fontSize: '.75rem' }}>Следующий вопрос</Box><Box sx={{ fontSize: '.875rem', fontWeight: 650, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{nextQuestion && !nextLoading && !isLoading ? nextQuestion.title : 'Обновляем…'}</Box></Box>
          {nextQuestion && !nextLoading && !isLoading && <Button component={RouterLink} to={`/questions/${nextQuestion.slug}`} variant="contained" sx={{ flexShrink: 0, bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}>Открыть →</Button>}
        </Box>}

        <Box aria-label={description} aria-busy={isLoading} sx={{ minWidth: 0, position: 'relative', border: `1px solid ${c.border}`, borderRadius: '7px', overflow: 'hidden', bgcolor: mode === 'dark' ? '#24201d' : '#fffdfa' }}>
          {(result || completion) && <ProgressStrip completion={completion} counts={counts} activeDifficulty={difficulty} onDifficultySelect={handleDifficultyChange} />}
          <Box aria-hidden sx={{ display: { xs: 'none', md: 'grid' }, gridTemplateColumns: 'minmax(0,1fr) 110px minmax(100px,.34fr) 40px', gap: 1.25, px: 2, py: 1, fontSize: '.75rem', color: c.textMuted, bgcolor: mode === 'dark' ? '#2d2521' : '#f7f1e9', borderBottom: `1px solid ${c.border}` }}><span>Вопрос</span><span>Сложность</span><span>Компании</span><span /></Box>
          {isLoading && result?.items.length ? <LinearProgress aria-label="Обновляем список вопросов" sx={{ position: 'absolute', top: 0, insetInline: 0, height: 2 }} /> : null}
          <Box sx={{ opacity: isLoading && result?.items.length ? 0.62 : 1 }}>{renderList()}</Box>
        </Box>

        {visibleQuestions.length > 0 && (
          <Stack
            direction={{ xs: 'column-reverse', sm: 'row' }}
            spacing={2}
            alignItems="center"
            justifyContent="space-between"
            sx={{ pt: 1 }}
          >
            <FormControl size="small" sx={{ minWidth: 130 }}>
              <InputLabel id="questions-limit-label">На странице</InputLabel>
              <Select
                labelId="questions-limit-label"
                label="На странице"
                value={String(limit)}
                disabled={isLoading}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
              >
                {LIMITS.map((n) => (
                  <MenuItem key={n} value={String(n)}>
                    {n}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {totalPages > 1 && (
              <Pagination
                count={totalPages}
                page={page}
                disabled={isLoading}
                onChange={(_, value) => setPage(value)}
                shape="rounded"
                siblingCount={isMobile ? 0 : 1}
                boundaryCount={1}
                sx={{ '& .MuiPaginationItem-root': { minWidth: 36, height: 36 } }}
              />
            )}
          </Stack>
        )}
        </Stack>
      </Box>

      {user?.is_admin && (
        <CreateQuestionDialog
          open={openDialog}
          onClose={() => setOpenDialog(false)}
          onCreated={handleQuestionCreated}
          categories={categories}
          isLoadingCategories={isLoadingCategories}
        />
      )}
    </Container>
  );
};
