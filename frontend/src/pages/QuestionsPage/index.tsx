import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Box,
  Button,
  ButtonBase,
  Container,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Pagination,
  Select,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { AddOutlined, Close, ErrorOutlineOutlined, QuizOutlined, SearchOffOutlined } from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import { useQueryClient } from '@tanstack/react-query';
import { keys } from '../../queries/keys';
import { useCategoryStats, useCompletionStats } from '../../queries/progress';
import { fetchQuestionList, useCategories, useQuestionList } from '../../queries/questions';
import { useAuth } from '../../context/auth-context';
import { EmptyState, FilterBar, PageHeader, SearchInput } from '../../components/ui';
import { radius, useTokens, wideFrame } from '../../theme/tokens';
import { DIFFICULTY_LABELS, plural } from '../../utils/difficulty';
import { bitSay } from '../../components/ui/bitVoice';
import { difficultyLine, sortLine, statusLine } from './bitLines';
import { listModeOf } from './listMode';
import { ModeBadge } from './ModeBadge';
import { CategoryChips, CategoryNav } from './CategoryNav';
import { ProgressOverview } from './ProgressOverview';
import type { MasterySummary } from './ProgressOverview';
import { DifficultyFilter, SortSelect, StatusFilter } from './QuestionsFilters';
import { LIMITS, applyPatch, hasActiveFilters, parseListState, serializeListState, statusFilter } from './urlState';
import type { ListState, Status } from './urlState';
import { QuestionListItem } from './QuestionListItem';
import { CreateQuestionDialog } from './CreateQuestionDialog';

const QUESTION_FORMS: [string, string, string] = ['вопрос', 'вопроса', 'вопросов'];
const SECTION_FORMS: [string, string, string] = ['разделе', 'разделах', 'разделах'];
const STATUS_LABELS: Record<Exclude<Status, ''>, string> = { due: 'На сегодня', new: 'Не начаты', review: 'Слабые', done: 'Знаю', todo: 'Не пройдены' };

/** Поле ввода в фокусе — горячие клавиши страницы не перехватываем. */
const isTyping = (el: Element | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

export const QuestionsPage = () => {
  const { user } = useAuth();
  const theme = useTheme();
  const { c } = useTokens();
  const navigate = useNavigate();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [searchParams, setSearchParams] = useSearchParams();

  const qc = useQueryClient();
  const categoriesQuery = useCategories({ includeInactive: true });
  const categories = useMemo(() => (categoriesQuery.data ?? []).filter((cat) => cat.is_active), [categoriesQuery.data]);
  const isLoadingCategories = categoriesQuery.isPending;

  const [openDialog, setOpenDialog] = useState(false);

  // Всё состояние списка живёт в URL: Back/forward и перезагрузка восстанавливают фильтры и страницу.
  const state = useMemo(() => parseListState(searchParams), [searchParams]);
  const { page, limit, sort: sortBy, dir: sortDir, difficulty, status } = state;
  const debouncedSearch = state.q;
  // Свежие параметры для update(), которую зовут и из отложенных эффектов; обновляем после рендера, а не во время него.
  const latestParams = useRef(searchParams);
  useLayoutEffect(() => {
    latestParams.current = searchParams;
  }, [searchParams]);

  // Любое изменение, кроме номера страницы, сбрасывает page. Скролл при смене фильтра не сбрасываем.
  const update = (patch: Partial<ListState>, opts: { replace?: boolean } = {}) => {
    const current = latestParams.current;
    const next = serializeListState(applyPatch(parseListState(current), patch), current);
    if (next.toString() === current.toString()) return;
    setSearchParams(next, { replace: opts.replace ?? false, preventScrollReset: !('page' in patch) });
  };

  // Поле поиска отзывчивое (локальное состояние), в URL пишется с задержкой через replace.
  const [search, setSearch] = useState(state.q);
  const lastWrittenQ = useRef(state.q);
  useEffect(() => {
    if (state.q === lastWrittenQ.current) return;
    lastWrittenQ.current = state.q;
    setSearch(state.q);
  }, [state.q]);
  useEffect(() => {
    const query = search.trim();
    if (query === lastWrittenQ.current) return;
    const timer = setTimeout(() => {
      lastWrittenQ.current = query;
      update({ q: query }, { replace: true });
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // «/» — к поиску, Esc в поиске — очистить и выйти из поля.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(document.activeElement)) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchRef.current) {
        setSearch('');
        searchRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Категория хранится в URL как slug (?category=python), API ждёт id.
  const categorySlug = state.category;
  const category = useMemo(() => (categorySlug ? categories.find((cat) => cat.slug === categorySlug) : undefined), [categories, categorySlug]);
  const categoryId = category?.id ?? '';
  const waitingForCategory = Boolean(categorySlug) && isLoadingCategories;
  const unknownCategory = Boolean(categorySlug) && !isLoadingCategories && !categoryId;

  // Неизвестный или неактивный slug иначе молча показал бы все вопросы под видом фильтра.
  useEffect(() => {
    if (!unknownCategory) return;
    const next = new URLSearchParams(latestParams.current);
    next.delete('category');
    setSearchParams(next, { replace: true, preventScrollReset: true });
  }, [unknownCategory, setSearchParams]);

  // Прогресс: общий и по разделам.
  const statsQuery = useCompletionStats();
  const categoryStatsQuery = useCategoryStats();
  const overall: MasterySummary | null = statsQuery.data
    ? {
        total: statsQuery.data.total ?? 0,
        passed: statsQuery.data.total_completed ?? 0,
        partial: statsQuery.data.total_partial ?? 0,
        failed: statsQuery.data.total_failed ?? 0,
        readiness: statsQuery.data.readiness ?? 0,
        due: statsQuery.data.due_count ?? 0,
      }
    : null;
  const byCategory = useMemo(() => {
    if (!categoryStatsQuery.data) return null;
    return new Map<string, MasterySummary>(
      categoryStatsQuery.data.map((s) => [
        s.category_id,
        {
          total: s.total_count,
          passed: s.completed_count,
          partial: s.partial_count ?? 0,
          failed: s.failed_count ?? 0,
          readiness: s.readiness ?? 0,
          due: s.due_count ?? 0,
        },
      ]),
    );
  }, [categoryStatsQuery.data]);
  const scopeSummary = categoryId ? (byCategory?.get(categoryId) ?? null) : overall;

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
  const listFilters = { ...baseFilters, ...statusFilter(status) };
  const list = useQuestionList({ ...listFilters, page, limit }, !waitingForCategory);

  // «Следующий вопрос»: сначала то, что пора повторить сегодня, потом первый неизученный
  // (или из выбранного статуса) при тех же фильтрах.
  const showNext = status !== 'done';
  const nextIsDue = status === 'due' || (status === '' && (scopeSummary?.due ?? 0) > 0);
  const nextFilters = nextIsDue
    ? { ...baseFilters, progress: 'due' as const }
    : status === 'new' || status === 'review'
      ? listFilters
      : { ...baseFilters, isCompleted: false };
  const nextQuery = useQuestionList({ ...nextFilters, page: 1, limit: 1 }, !waitingForCategory && showNext);
  const nextQuestion = showNext ? (nextQuery.data?.items[0] ?? null) : null;
  const nextLoading = waitingForCategory || (showNext && (nextQuery.isPending || nextQuery.isPlaceholderData));

  const result = list.data;
  const failed = list.isError;
  const isLoading = waitingForCategory || list.isPending || list.isPlaceholderData;
  const total = result?.total ?? 0;
  const totalPages = Math.ceil(total / limit);
  const counts = result?.facets?.difficulty ?? null;
  const visibleQuestions = result?.items ?? [];
  const allCount = categories.reduce((n, cat) => n + (cat.question_count ?? 0), 0);

  // Случайный вопрос из текущей выборки: страница размером 1 со случайным номером.
  const [randomLoading, setRandomLoading] = useState(false);
  const handleRandom = async () => {
    if (!total) return;
    setRandomLoading(true);
    try {
      const filters = { ...listFilters, page: 1 + Math.floor(Math.random() * total), limit: 1 };
      const data = await qc.fetchQuery({ queryKey: keys.questions.list(filters), queryFn: ({ signal }) => fetchQuestionList(filters, signal) });
      const picked = data.items[0];
      if (picked) navigate(`/questions/${picked.slug}`);
    } finally {
      setRandomLoading(false);
    }
  };

  const handleCategoryChange = (id: string) => update({ category: categories.find((cat) => cat.id === id)?.slug ?? '' });
  // Смена режима — повод для Бита сказать пару слов (только на действие пользователя, не при загрузке).
  const say = ({ text, tone }: { text: string; tone: Parameters<typeof bitSay>[1] }) => bitSay(text, tone);
  const handleDifficultyChange = (value: ListState['difficulty']) => {
    if (value !== difficulty) say(difficultyLine(value, value ? counts?.[value] : undefined));
    update({ difficulty: value });
  };
  const handleStatusChange = (value: Status) => {
    if (value !== status) {
      const review = scopeSummary ? scopeSummary.partial + scopeSummary.failed : 0;
      say(
        statusLine(
          value,
          scopeSummary && { passed: scopeSummary.passed, review, due: scopeSummary.due, fresh: Math.max(0, scopeSummary.total - scopeSummary.passed - review) },
        ),
      );
    }
    update({ status: value });
  };
  const handleSortChange = (sort: string, dir: ListState['dir']) => {
    if (sort !== sortBy || dir !== sortDir) say(sortLine(sort, dir));
    update({ sort, dir });
  };
  const mode = listModeOf(sortBy, sortDir);
  const modeColor = mode.color(c);
  const setPage = (value: number) => update({ page: value });

  const handleResetFilters = () => {
    lastWrittenQ.current = '';
    setSearch('');
    const next = new URLSearchParams(searchParams);
    for (const key of ['category', 'q', 'difficulty', 'status', 'sort', 'dir', 'page', 'limit']) next.delete(key);
    setSearchParams(next, { preventScrollReset: true });
  };

  const handleQuestionCreated = () => {
    void qc.invalidateQueries({ queryKey: keys.questions.all });
    void qc.invalidateQueries({ queryKey: keys.stats });
    void qc.invalidateQueries({ queryKey: ['categories'] });
  };

  const hasAnyFilter = hasActiveFilters(state);
  const activeChips = [
    category && { key: 'category', label: category.name },
    state.q && { key: 'q', label: `«${state.q}»` },
    difficulty && { key: 'difficulty', label: DIFFICULTY_LABELS[difficulty] },
    status && { key: 'status', label: STATUS_LABELS[status] },
  ].filter((x): x is { key: 'category' | 'q' | 'difficulty' | 'status'; label: string } => Boolean(x));
  const removeFilter = (key: (typeof activeChips)[number]['key']) => {
    if (key === 'q') setSearch('');
    else update({ [key]: '' });
  };
  const mobileFilterCount = [difficulty, status].filter(Boolean).length;

  const rangeStart = total ? (page - 1) * limit + 1 : 0;
  const rangeEnd = Math.min(page * limit, total);
  const description = categories.length
    ? `${allCount} ${plural(allCount, QUESTION_FORMS)} в ${categories.length} ${plural(categories.length, SECTION_FORMS)} — отмечайте, что уже знаете, и возвращайтесь к слабым местам.`
    : 'Вопросы для подготовки к собеседованиям';
  const resultsLabel = isLoading && !result ? 'Загружаем вопросы…' : `${total} ${plural(total, QUESTION_FORMS)}`;

  const renderList = () => {
    if (isLoading && (!result || result.items.length === 0)) {
      return (
        <Stack spacing={0}>
          {Array.from({ length: Math.max(1, Math.min(limit, result?.items.length || 6)) }).map((_, i) => (
            <Box key={i} sx={{ px: 2, py: 1.5, borderBottom: `1px solid ${c.border}` }}>
              <Skeleton variant="text" width={`${55 + ((i * 17) % 35)}%`} sx={{ fontSize: '1rem' }} />
              <Skeleton variant="text" width="30%" sx={{ fontSize: '.75rem' }} />
            </Box>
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

    if (!isLoading && visibleQuestions.length === 0) {
      if (status === 'due' && !state.q && !difficulty)
        return (
          <EmptyState
            icon={<QuizOutlined />}
            title="На сегодня всё"
            description="Вопросы вернутся сюда в день повторения: «Не прошёл» — завтра, «Частично» — через 3 дня, «Прошёл» — через 7, 21, 60 дней."
          />
        );
      if (status === 'review' && !state.q && !difficulty)
        return <EmptyState icon={<QuizOutlined />} title="Повторять нечего" description="Вопросы с отметкой «Частично» или «Не прошёл» появятся здесь." />;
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
        {visibleQuestions.map((question) => (
          <QuestionListItem
            key={question.id}
            question={question}
            // в выбранном разделе его название в каждой строке — лишний шум
            categoryName={categoryId ? null : (categories.find((cat) => cat.id === question.category_id)?.name ?? question.category?.name ?? null)}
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
        description={description}
        actions={
          user?.is_admin ? (
            <Button color="secondary" variant="contained" startIcon={<AddOutlined sx={{ fontSize: 18 }} />} onClick={() => setOpenDialog(true)}>
              Вопрос
            </Button>
          ) : undefined
        }
      />

      <Box
        sx={{
          display: 'block',
          '@media (min-width:1024px)': { display: 'grid', gridTemplateColumns: '220px minmax(0,1fr)' },
          gap: { md: 3, lg: 4 },
          alignItems: 'start',
        }}
      >
        <Box
          component="aside"
          sx={{
            display: 'none',
            '@media (min-width:1024px)': { display: 'block' },
            position: 'sticky',
            top: 'calc(var(--app-header-height, 64px) + 16px)',
            maxHeight: 'calc(100vh - var(--app-header-height, 64px) - 32px)',
            overflowY: 'auto',
            minWidth: 0,
            scrollbarWidth: 'thin',
          }}
        >
          <CategoryNav
            categories={categories}
            activeId={categoryId}
            onSelect={handleCategoryChange}
            loading={isLoadingCategories}
            progress={byCategory}
            totalCount={allCount}
            overall={overall}
          />
        </Box>

        <Stack spacing={2} sx={{ minWidth: 0 }}>
          <Box sx={{ '@media (min-width:1024px)': { display: 'none' } }}>
            <CategoryChips categories={categories} activeId={categoryId} onSelect={handleCategoryChange} />
          </Box>

          <ProgressOverview
            scope={category?.name ?? 'Все вопросы'}
            summary={scopeSummary}
            status={status}
            onStatusSelect={handleStatusChange}
            next={nextQuestion}
            nextLoading={nextLoading}
            showNext={showNext}
            nextIsDue={nextIsDue}
            onRandom={() => void handleRandom()}
            randomDisabled={isLoading || total === 0}
            randomLoading={randomLoading}
          />

          {/* Поиск и фильтры: на десктопе в одну строку, на телефоне фильтры уходят в нижнюю панель. */}
          <Stack direction="row" alignItems="center" gap={1.5} flexWrap="wrap" sx={{ rowGap: 1.25 }}>
            <Box sx={{ flex: '1 1 260px', minWidth: 0, maxWidth: { lg: 420 } }}>
              <FilterBar desktopLeadingOnly activeCount={mobileFilterCount} onReset={handleResetFilters}
                leading={
                  <SearchInput
                    value={search}
                    onChange={setSearch}
                    placeholder="Поиск по вопросам"
                    inputRef={searchRef}
                    hint={
                      <Box component="kbd" sx={{ display: { xs: 'none', md: 'inline-flex' }, px: 0.75, py: 0.1, fontSize: '.7rem', fontFamily: 'inherit', color: c.textSubtle, border: `1px solid ${c.border}`, borderRadius: '5px' }}>
                        /
                      </Box>
                    }
                  />
                }
              >
                <Box>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>Сложность</Typography>
                  <DifficultyFilter value={difficulty} counts={counts} onChange={handleDifficultyChange} />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.75 }}>Статус</Typography>
                  <StatusFilter value={status} onChange={handleStatusChange} />
                </Box>
              </FilterBar>
            </Box>
            <Stack direction="row" gap={1.5} flexWrap="wrap" sx={{ display: 'none', '@media (min-width:1024px)': { display: 'flex' } }}>
              {/* статус на десктопе выбирается в карточке прогресса (Знаю / Повторить / Не начаты) */}
              <DifficultyFilter value={difficulty} counts={counts} onChange={handleDifficultyChange} />
            </Stack>
          </Stack>

          <Box aria-label={resultsLabel} aria-busy={isLoading} sx={{ minWidth: 0, position: 'relative', border: `1px solid ${c.border}`, borderTop: `2px solid ${modeColor}`, borderRadius: `${radius.lg}px`, overflow: 'hidden', bgcolor: c.panel, transition: 'border-color .3s' }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              justifyContent="space-between"
              gap={1.25}
              sx={{ px: 2, py: 1.25, bgcolor: c.panelHead, backgroundImage: `linear-gradient(90deg, ${alpha(modeColor, 0.1)}, transparent 55%)`, borderBottom: `1px solid ${c.border}` }}
            >
              <Stack direction="row" alignItems="center" gap={0.75} flexWrap="wrap" sx={{ minWidth: 0 }}>
                <ModeBadge key={`${sortBy}:${sortDir}`} mode={mode} />
                <Typography sx={{ fontSize: '.875rem', fontWeight: 700, mr: 0.5 }} aria-live="polite">
                  {isLoading && !result ? 'Загружаем…' : total ? `${rangeStart}–${rangeEnd} из ${total}` : '0 вопросов'}
                </Typography>
                {activeChips.map((chip) => (
                  <ButtonBase
                    key={chip.key}
                    onClick={() => removeFilter(chip.key)}
                    aria-label={`Убрать фильтр: ${chip.label}`}
                    sx={{
                      gap: 0.5,
                      pl: 1,
                      pr: 0.6,
                      height: 26,
                      borderRadius: 99,
                      fontSize: '.75rem',
                      color: c.text,
                      bgcolor: c.accentSoft,
                      border: `1px solid ${c.accentBorder}`,
                      maxWidth: 220,
                      '&:hover': { borderColor: c.accent },
                      '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 },
                    }}
                  >
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{chip.label}</Box>
                    <Close sx={{ fontSize: 14, color: c.textMuted }} />
                  </ButtonBase>
                ))}
                {activeChips.length > 1 && (
                  <Button size="small" onClick={handleResetFilters} sx={{ minWidth: 0, px: 1, fontSize: '.75rem' }}>
                    Сбросить всё
                  </Button>
                )}
              </Stack>
              <SortSelect sort={sortBy} dir={sortDir} onChange={handleSortChange} fullWidth={isMobile} />
            </Stack>
            {isLoading && result?.items.length ? <LinearProgress aria-label="Обновляем список вопросов" sx={{ position: 'absolute', top: 0, insetInline: 0, height: 2 }} /> : null}
            <Box sx={{ opacity: isLoading && result?.items.length ? 0.62 : 1, transition: 'opacity .15s' }}>{renderList()}</Box>
          </Box>

          {visibleQuestions.length > 0 && (
            <Stack direction={{ xs: 'column-reverse', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between" sx={{ pt: 0.5 }}>
              <FormControl size="small" sx={{ minWidth: 130 }}>
                <InputLabel id="questions-limit-label">На странице</InputLabel>
                <Select
                  labelId="questions-limit-label"
                  label="На странице"
                  value={String(limit)}
                  disabled={isLoading}
                  onChange={(e) => update({ limit: Number(e.target.value) })}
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
