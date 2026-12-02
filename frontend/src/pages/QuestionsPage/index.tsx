import { useEffect, useMemo, useRef, useState } from 'react';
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
import { AddOutlined, ApiOutlined, CategoryOutlined, CodeRounded, DataObjectOutlined, ErrorOutlineOutlined, LayersOutlined, QuizOutlined, SearchOffOutlined } from '@mui/icons-material';
import { questionService } from '../../services/questionService';
import { categoryService } from '../../services/categoryService';
import { questionCompletionService } from '../../services/questionCompletionService';
import { useAuth } from '../../context/auth-context';
import type { Category, Question } from '../../types';
import { EmptyState, FilterBar, PageHeader, SearchInput } from '../../components/ui';
import { radius, useTokens, wideFrame } from '../../theme/tokens';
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
  page: number;
  limit: number;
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
  const { c, mode } = useTokens();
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
  const [nextResult, setNextResult] = useState<{ key: string; question: Question | null } | null>(null);
  const allQuestionsCache = useRef(new Map<string, Promise<Question[]>>());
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
    const query = search.trim();
    if (query === debouncedSearch) return;
    const timer = setTimeout(() => {
      setDebouncedSearch(query);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search, debouncedSearch]);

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

        // Пагинация API ограничена 1000 записями. Кэшируем полную выборку
        // отдельно от номера страницы, чтобы переходы не загружали её повторно.
        const cacheKey = JSON.stringify([difficulty, categoryId, sortBy, sortDir, isCompletedFilter, reloadKey, statsKey]);
        let allPromise = allQuestionsCache.current.get(cacheKey);
        if (!allPromise) {
          allPromise = (async () => {
            const first = await questionService.getQuestions(1, 1000, true, difficulty || undefined, sortBy, sortDir, categoryId || undefined, true, isCompletedFilter);
            const items = [...first.items];
            for (let p = 2; items.length < first.total; p++) {
              const part = await questionService.getQuestions(p, 1000, true, difficulty || undefined, sortBy, sortDir, categoryId || undefined, true, isCompletedFilter);
              if (!part.items.length) break;
              items.push(...part.items);
            }
            return items;
          })();
          allQuestionsCache.current.set(cacheKey, allPromise);
          if (allQuestionsCache.current.size > 12) allQuestionsCache.current.delete(allQuestionsCache.current.keys().next().value!);
          allPromise.catch(() => allQuestionsCache.current.delete(cacheKey));
        }
        const allItems = await allPromise;
        const filtered = actualSearch ? allItems.filter(q => q.title.toLowerCase().includes(actualSearch.toLowerCase())) : allItems;
        if (!cancelled) setResult({ key: requestKey, page, limit,
          items: actualSearch ? filtered.slice((page - 1) * limit, page * limit) : data.items,
          total: actualSearch ? filtered.length : data.total, counts: countByDifficulty(filtered), failed: false });
      } catch (error) {
        console.error('Failed to load questions:', error);
        if (!cancelled) {
          setResult({ key: requestKey, page, limit, items: [], total: 0, counts: { easy: 0, medium: 0, hard: 0 }, failed: true });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [page, limit, difficulty, categoryId, debouncedSearch, sortBy, sortDir, isCompletedFilter, requestKey, waitingForCategory, statsKey, reloadKey]);

  const nextKey = JSON.stringify([waitingForCategory, isCompletedFilter, difficulty, sortBy, sortDir, categoryId, debouncedSearch, statsKey, reloadKey]);
  useEffect(() => {
    if (waitingForCategory || isCompletedFilter === true) { setNextResult({ key: nextKey, question: null }); return; }
    let cancelled = false;
    (async () => {
      try {
        let pageNumber = 1;
        let seen = 0;
        do {
          const response = await questionService.getQuestions(pageNumber++, 1000, true, difficulty || undefined, sortBy, sortDir, categoryId || undefined, true, false);
          seen += response.items.length;
          const candidate = response.items.find(q => q.title.toLowerCase().includes(debouncedSearch.toLowerCase()));
          if (candidate) { if (!cancelled) setNextResult({ key: nextKey, question: candidate }); return; }
          if (!response.items.length || seen >= response.total) break;
        } while (!cancelled);
        if (!cancelled) setNextResult({ key: nextKey, question: null });
      } catch (error) { console.error('Failed to find next question:', error); if (!cancelled) setNextResult({ key: nextKey, question: null }); }
    })();
    return () => { cancelled = true; };
  }, [waitingForCategory, isCompletedFilter, difficulty, sortBy, sortDir, categoryId, debouncedSearch, statsKey, reloadKey, nextKey]);

  const isLoading = waitingForCategory || result?.key !== requestKey;
  const total = result?.total ?? 0;
  const totalPages = Math.ceil(total / limit);

  const visibleQuestions = result?.items ?? [];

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

  const description = isLoading && !result
    ? 'Обновляем список вопросов…'
    : result
    ? hasAnyFilter && !isLoading
      ? `Найдено ${total} ${plural(total, QUESTION_FORMS)}`
      : `${total} ${plural(total, QUESTION_FORMS)} для подготовки к собеседованиям`
    : 'Вопросы для подготовки к собеседованиям';

  const getCategoryName = (question: Question) =>
    categories.find((cat) => cat.id === question.category_id)?.name ?? question.category?.name ?? null;

  const getCategoryIcon = (category: Category) => {
    const key = `${category.slug} ${category.name}`.toLowerCase();
    if (/python|javascript|typescript|program|код/.test(key)) return <CodeRounded />;
    if (/database|sql|баз|данн/.test(key)) return <DataObjectOutlined />;
    if (/api|backend|бэк|сеть/.test(key)) return <ApiOutlined />;
    return <LayersOutlined />;
  };

  const renderList = () => {
    if (isLoading && (!result || result.failed || result.items.length === 0)) {
      return (
        <Stack spacing={1.25}>
          {Array.from({ length: Math.max(1, Math.min(limit, result?.items.length || 6)) }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: `${radius.lg}px` }} />
          ))}
        </Stack>
      );
    }

    if (!isLoading && result?.failed) {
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
      <Stack spacing={1.25}>
        {questionsToRender.map((question, i) => (
          <QuestionListItem
            key={question.id}
            question={question}
            index={((result?.page ?? page) - 1) * (result?.limit ?? limit) + i + 1}
            categoryName={getCategoryName(question)}
            currentUserId={user?.id || undefined}
            onCompletionChange={refreshStats}
          />
        ))}
      </Stack>
    );
  };

  return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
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

      <Box sx={{ display: 'block', '@media (min-width:1024px)': { display: 'grid', gridTemplateColumns: '260px minmax(0,1fr)' }, gap: { md: 2.5, lg: 3.5 }, alignItems: 'start' }}>
        <Box component="aside" aria-label="Фильтры вопросов" sx={{ display: 'none', '@media (min-width:1024px)': { display: 'block' }, position: 'sticky', top: 'calc(var(--app-header-height, 64px) + 16px)', maxHeight: 'calc(100vh - var(--app-header-height, 64px) - 32px)', overflowY: 'auto', minWidth: 0 }}>
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 3, p: 1.5, bgcolor: 'background.paper', boxShadow: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ px: 1, pb: 1.2 }}>
              <CategoryOutlined sx={{ fontSize: 18, color: 'text.secondary' }} />
              <Box component="span" sx={{ fontSize: '.78rem', fontWeight: 750, letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary' }}>Разделы</Box>
            </Stack>
            <Button fullWidth onClick={() => handleCategoryChange('')} aria-pressed={!categoryId} startIcon={<LayersOutlined sx={{ fontSize: 18 }} />} sx={{
              justifyContent: 'flex-start', minHeight: 40, px: 1.25, mb: .5, borderRadius: 2,
              fontWeight: !categoryId ? 700 : 500, color: !categoryId ? 'text.primary' : 'text.secondary',
              bgcolor: !categoryId ? 'action.selected' : 'transparent',
              '&:hover': { bgcolor: 'action.hover' },
            }}>
              Все вопросы <Box component="span" sx={{ ml: 'auto', fontSize: '.75rem', color: 'text.secondary' }}>{categories.reduce((n, category) => n + (category.question_count ?? 0), 0)}</Box>
            </Button>
            <List dense disablePadding>
              {categories.map((category) => (
                <ListItemButton key={category.id} selected={category.id === categoryId} aria-pressed={category.id === categoryId} onClick={() => handleCategoryChange(category.id)} sx={{ borderRadius: 2, minWidth: 0, minHeight: 40, px: 1.25, mb: .25, '&.Mui-selected': { bgcolor: 'action.selected', '&:hover': { bgcolor: 'action.hover' } } }}>
                  <Box sx={{ width: 28, height: 28, display: 'grid', placeItems: 'center', flexShrink: 0, mr: 1, borderRadius: 1.5, color: category.id === categoryId ? 'text.primary' : 'text.secondary', bgcolor: category.id === categoryId ? 'background.paper' : 'action.hover', '& .MuiSvgIcon-root': { fontSize: 17 } }}>{getCategoryIcon(category)}</Box>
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
            border: `1px solid ${c.border}`, borderRadius: '16px',
            background: mode === 'dark' ? 'linear-gradient(115deg, #261e18, #171513 75%)' : 'linear-gradient(115deg, #f8efe2, #f9f7f4 75%)',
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

        {(result || completion) && (
          <ProgressStrip
            completion={completion}
            counts={result?.counts ?? { easy: 0, medium: 0, hard: 0 }}
            activeDifficulty={difficulty}
            onDifficultySelect={handleDifficultyChange}
          />
        )}

        {(nextResult?.question || nextResult?.key !== nextKey || isLoading) && <Box aria-busy={isLoading || nextResult?.key !== nextKey} sx={{ height: 112, boxSizing: 'border-box', p: 2, border: `1px solid ${c.accentBorder}`, borderRadius: 3, bgcolor: c.accentSoft, minWidth: 0 }}>
          <Box sx={{ color: c.textMuted, fontSize: '.8rem' }}>Следующий вопрос</Box>
          {nextResult?.question && nextResult.key === nextKey && !isLoading
            ? <Button component={RouterLink} to={`/questions/${nextResult.question.id}`} sx={{ px: 0, maxWidth: '100%', minWidth: 0, textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{nextResult.question.title} →</Button>
            : <Box component="span" sx={{ color: c.textMuted }}>Обновляем…</Box>}
        </Box>}

        <Box aria-busy={isLoading} sx={{ minWidth: 0, position: 'relative' }}>
          {isLoading && result?.items.length ? (
            <LinearProgress aria-label="Обновляем список вопросов" sx={{ position: 'absolute', top: -5, insetInline: 0, height: 2 }} />
          ) : null}
          <Box sx={{ opacity: isLoading && result?.items.length ? 0.62 : 1 }}>
            {renderList()}
          </Box>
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
                page={isLoading ? result?.page ?? page : page}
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
