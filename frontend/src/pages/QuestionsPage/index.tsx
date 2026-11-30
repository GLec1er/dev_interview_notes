import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Pagination,
  Select,
  Skeleton,
  Stack,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { AddOutlined, ErrorOutlineOutlined, QuizOutlined, SearchOffOutlined } from '@mui/icons-material';
import { questionService } from '../../services/questionService';
import { categoryService } from '../../services/categoryService';
import { questionCompletionService } from '../../services/questionCompletionService';
import { useAuth } from '../../context/AuthContext';
import type { Category, Question } from '../../types';
import { EmptyState, FilterBar, PageHeader, SearchInput } from '../../components/ui';
import { radius } from '../../theme/tokens';
import { plural } from '../../utils/difficulty';
import type { Difficulty } from '../../utils/difficulty';
import { ProgressStrip } from './ProgressStrip';
import type { CompletionSummary } from './ProgressStrip';
import { DEFAULT_SORT_BY, DEFAULT_SORT_DIR, QuestionsFilters } from './QuestionsFilters';
import { QuestionListItem } from './QuestionListItem';
import { CreateQuestionDialog } from './CreateQuestionDialog';

const LIMITS = [5, 10, 20, 50];
const DEFAULT_LIMIT = 10;
const QUESTION_FORMS: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];

interface ListResult {
  key: string;
  items: Question[];
  total: number;
  counts: Record<Difficulty, number>;
  failed: boolean;
}

const countByDifficulty = (items: Question[]): Record<Difficulty, number> => ({
  easy: items.filter((q) => q.difficulty === 'easy').length,
  medium: items.filter((q) => q.difficulty === 'medium').length,
  hard: items.filter((q) => q.difficulty === 'hard').length,
});

export const QuestionsPage = () => {
  const { user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [searchParams, setSearchParams] = useSearchParams();

  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [difficulty, setDifficulty] = useState<string>('');
  const [isCompletedFilter, setIsCompletedFilter] = useState<boolean | undefined>(undefined);
  const [sortBy, setSortBy] = useState<string>(DEFAULT_SORT_BY);
  const [sortDir, setSortDir] = useState<string>(DEFAULT_SORT_DIR);

  const [result, setResult] = useState<ListResult | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [completion, setCompletion] = useState<CompletionSummary | null>(null);
  const [statsKey, setStatsKey] = useState(0);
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
    let cancelled = false;
    (async () => {
      try {
        const stats = await questionCompletionService.getCompletionStats();
        if (!cancelled) {
          setCompletion({
            completed: stats.total_completed,
            total: stats.total,
            percentage: stats.overall_percentage,
          });
        }
      } catch (err) {
        console.error('Failed to load completion stats:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [statsKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await categoryService.getCategories(1, 100, true);
        if (!cancelled) setCategories(data.items.filter((cat: Category) => cat.is_active));
      } catch (err) {
        console.error('Failed to load categories:', err);
      } finally {
        if (!cancelled) setIsLoadingCategories(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const requestKey = JSON.stringify([
    page,
    limit,
    difficulty,
    categoryId,
    debouncedSearch,
    sortBy,
    sortDir,
    isCompletedFilter ?? null,
    reloadKey,
  ]);

  useEffect(() => {
    if (waitingForCategory) return;
    let cancelled = false;

    (async () => {
      const actualSearch = debouncedSearch.trim();
      // Всегда показываем только опубликованные вопросы
      const isPublished = true;
      try {
        const data = await questionService.getQuestions(
          page,
          limit,
          isPublished,
          difficulty || undefined,
          sortBy,
          sortDir,
          categoryId || undefined,
          true,
          isCompletedFilter,
        );

        if (actualSearch) {
          // Поиск по названию идёт локально по загруженной странице.
          const filtered = data.items.filter((q) => q.title.toLowerCase().includes(actualSearch.toLowerCase()));
          if (!cancelled) {
            setResult({ key: requestKey, items: filtered, total: filtered.length, counts: countByDifficulty(filtered), failed: false });
          }
          return;
        }

        const statsData = await questionService.getQuestions(
          1,
          1000000,
          isPublished,
          difficulty || undefined,
          sortBy,
          sortDir,
          categoryId || undefined,
          true,
          isCompletedFilter,
        );
        if (!cancelled) {
          setResult({
            key: requestKey,
            items: data.items,
            total: data.total,
            counts: countByDifficulty(statsData.items),
            failed: false,
          });
        }
      } catch (error) {
        console.error('Failed to load questions:', error);
        if (!cancelled) {
          setResult({ key: requestKey, items: [], total: 0, counts: { easy: 0, medium: 0, hard: 0 }, failed: true });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, limit, difficulty, categoryId, debouncedSearch, sortBy, sortDir, isCompletedFilter, requestKey, waitingForCategory]);

  const isLoading = waitingForCategory || result?.key !== requestKey;
  const total = result?.total ?? 0;
  const totalPages = Math.ceil(total / limit);

  const visibleQuestions = useMemo(() => {
    const items = result?.items ?? [];
    if (!debouncedSearch) return items;
    const startIndex = (page - 1) * limit;
    return items.slice(startIndex, startIndex + limit);
  }, [result, debouncedSearch, page, limit]);

  const refreshStats = () => setStatsKey((prev) => prev + 1);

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
    setReloadKey((prev) => prev + 1);
    refreshStats();
  };

  const isSortChanged = sortBy !== DEFAULT_SORT_BY || sortDir !== DEFAULT_SORT_DIR;
  const activeCount = [Boolean(categorySlug), Boolean(difficulty), isCompletedFilter !== undefined, isSortChanged].filter(
    Boolean,
  ).length;
  const hasAnyFilter = activeCount > 0 || Boolean(debouncedSearch);

  const description = result
    ? hasAnyFilter
      ? `Найдено ${total} ${plural(total, QUESTION_FORMS)}`
      : `${total} ${plural(total, QUESTION_FORMS)} для подготовки к собеседованиям`
    : 'Вопросы для подготовки к собеседованиям';

  const getCategoryName = (question: Question) =>
    categories.find((cat) => cat.id === question.category_id)?.name ?? question.category?.name ?? null;

  const renderList = () => {
    if (isLoading) {
      return (
        <Stack spacing={1.25}>
          {Array.from({ length: Math.min(limit, 6) }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: `${radius.lg}px` }} />
          ))}
        </Stack>
      );
    }

    if (result?.failed) {
      return (
        <EmptyState
          icon={<ErrorOutlineOutlined />}
          title="Не удалось загрузить вопросы"
          description="Проверьте соединение и попробуйте ещё раз."
          action={
            <Button variant="outlined" onClick={() => setReloadKey((prev) => prev + 1)}>
              Повторить
            </Button>
          }
        />
      );
    }

    if (visibleQuestions.length === 0) {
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
      <Stack spacing={1.25}>
        {visibleQuestions.map((question, i) => (
          <QuestionListItem
            key={question.id}
            question={question}
            index={(page - 1) * limit + i + 1}
            categoryName={getCategoryName(question)}
            currentUserId={user?.id || undefined}
            onCompletionChange={refreshStats}
          />
        ))}
      </Stack>
    );
  };

  return (
    <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
      <PageHeader
        title="Вопросы"
        description={description}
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

      <Stack spacing={2}>
        <FilterBar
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

        {(result || completion) && (
          <ProgressStrip
            completion={completion}
            counts={result?.counts ?? { easy: 0, medium: 0, hard: 0 }}
            activeDifficulty={difficulty}
            onDifficultySelect={handleDifficultyChange}
          />
        )}

        <Box>{renderList()}</Box>

        {!isLoading && visibleQuestions.length > 0 && (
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
