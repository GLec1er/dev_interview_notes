import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Container,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import {
  QuizOutlined as QuizIcon,
  SearchOff as SearchOffIcon,
  BusinessOutlined as BusinessIcon,
  ChevronLeft,
  ChevronRight,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ConfirmDialog, EmptyState, FilterBar, PageHeader, SearchInput } from '../../components/ui';
import { bitSay, pickLine } from '../../components/ui/bitVoice';
import {
  DEFAULT_OPTIONS,
  buildPlan,
  loadSession,
  newSession,
  saveSession,
  scoreOf,
  type InterviewOptions,
} from '../../components/interview/session';
import { useCompany, useCompanyQuestions } from '../../queries/companies';
import { useProgress, useSetMastery, useToggleFavorite } from '../../queries/progress';
import type { MasteryLevel, Question } from '../../types';
import { useTokens, wideFrame } from '../../theme/tokens';
import { CompanyHero } from './CompanyHero';
import { LastInterviewCard } from './LastInterviewCard';
import { MockInterviewCard } from './MockInterviewCard';
import { QuestionRow, QuestionTableHead } from './QuestionTable';
import {
  SORTS,
  SORT_LABEL,
  STATUSES,
  STATUS_LABEL,
  activeFilterCount,
  applyPatch,
  categoriesOf,
  companyBitLine,
  countByDifficulty,
  countLevels,
  filterAndSort,
  lastInterviewOf,
  parseState,
  serializeState,
  type CompanyListState,
} from './companyView';

const NO_QUESTIONS: Question[] = [];
const PAGE_SIZE = 10;

type QuickStart = 'weak' | 'unpassed' | 'all';

export const CompanyQuestionsPage = () => {
  const navigate = useNavigate();
  const { companyId } = useParams<{ companyId: string }>();
  const { c } = useTokens();
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseState(params), [params]);

  const companyQuery = useCompany(companyId);
  const questionsQuery = useCompanyQuestions(companyId);
  const progress = useProgress();
  const setMastery = useSetMastery();
  const toggleFavorite = useToggleFavorite();
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [completionError, setCompletionError] = useState(false);
  const [search, setSearch] = useState(state.q);
  const [confirmQuick, setConfirmQuick] = useState<QuickStart | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [reserved, setReserved] = useState({ key: '', height: 0 });
  // Сессия читается при входе на страницу: собеседование живёт на другом маршруте
  const [session] = useState(() => loadSession(companyId));

  const isLoading = companyQuery.isPending || questionsQuery.isPending;
  const loadError = companyQuery.isError || questionsQuery.isError;
  const notFound = isAxiosError(companyQuery.error) && companyQuery.error.response?.status === 404;
  const statusesError = progress.isError;
  const progressReady = progress.isSuccess;

  const update = (patch: Partial<CompanyListState>, replace = false) =>
    setParams((prev) => serializeState(applyPatch(parseState(prev), patch), prev), { replace });

  useEffect(() => {
    if (search.trim() === state.q.trim()) return;
    const timer = setTimeout(() => update({ q: search }, true), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- update пересоздаётся на каждый рендер
  }, [search, state.q]);

  const company = companyQuery.data ?? null;
  const questions = questionsQuery.data?.items ?? NO_QUESTIONS;
  const { levelOf, favorites, completed } = progress;

  const counts = countLevels(questions, levelOf);
  const byDifficulty = countByDifficulty(questions, levelOf);
  const categories = useMemo(() => categoriesOf(questions), [questions]);
  const commonCategory = categories.length === 1 ? categories[0].name : undefined;
  const filtered = filterAndSort(questions, state, { levelOf, favorites });
  const questionIds = useMemo(() => new Set(questions.map((q) => q.id)), [questions]);
  const last = useMemo(() => lastInterviewOf(session, questionIds), [session, questionIds]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visiblePage = Math.min(state.page, pageCount);
  const start = (visiblePage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  // Высота списка не «прыгает» при листании: резервируем максимум увиденного для текущих фильтров
  const filterKey = [state.q, state.status, state.difficulty, state.category, state.sort].join('|');
  useLayoutEffect(() => {
    if (!isLoading && filtered.length && listRef.current) {
      const height = Math.ceil(listRef.current.scrollHeight);
      setReserved((prev) =>
        prev.key === filterKey && prev.height >= height
          ? prev
          : {
              key: filterKey,
              height: prev.key === filterKey ? Math.max(prev.height, height) : height,
            },
      );
    }
  }, [isLoading, visiblePage, filtered.length, filterKey]);
  useEffect(() => {
    const resetHeight = () => setReserved({ key: '', height: 0 });
    window.addEventListener('resize', resetHeight);
    return () => window.removeEventListener('resize', resetHeight);
  }, []);

  // Бит комментирует прогресс по компании один раз, когда всё загрузилось
  const spokeRef = useRef<string | null>(null);
  useEffect(() => {
    if (!company || !progressReady || isLoading || spokeRef.current === company.id) return;
    spokeRef.current = company.id;
    const line = companyBitLine(company.name, countLevels(questions, levelOf), last);
    if (line) bitSay(pickLine(line.key, line.lines), line.tone);
  }, [company, progressReady, isLoading, questions, levelOf, last]);

  const base = `/companies/${companyId}/interview`;
  const unfinishedWithAnswers = Boolean(last && !last.finished && last.answered > 0);

  const quickPlan = (kind: QuickStart): { ids: string[]; options: InterviewOptions } => {
    if (kind === 'weak') {
      const weak = filterAndSort(
        questions,
        { ...state, q: '', difficulty: '', category: '', status: '', sort: 'weak' },
        { levelOf, favorites },
      ).filter((q) => {
        const level = levelOf(q.id);
        return level === 'failed' || level === 'partial';
      });
      return {
        ids: weak.map((q) => q.id),
        options: { ...DEFAULT_OPTIONS, count: 0, order: 'sequential', onlyNew: false },
      };
    }
    const options: InterviewOptions =
      kind === 'unpassed'
        ? { ...DEFAULT_OPTIONS, count: 10, order: 'random', onlyNew: true }
        : { ...DEFAULT_OPTIONS, count: 0, order: 'random', onlyNew: false };
    return { ids: buildPlan(questions, options, completed), options };
  };

  const runQuick = (kind: QuickStart) => {
    const { ids, options } = quickPlan(kind);
    if (!ids.length) return;
    saveSession(companyId, newSession(ids, options));
    navigate(`${base}/0`);
  };

  const requestQuick = (kind: QuickStart) =>
    unfinishedWithAnswers ? setConfirmQuick(kind) : runQuick(kind);

  const handleSetLevel = async (questionId: string, level: MasteryLevel | null) => {
    setPendingIds((prev) => ({ ...prev, [questionId]: true }));
    try {
      await setMastery.mutateAsync({ id: questionId, level });
      setCompletionError(false);
    } catch (err) {
      console.error('Failed to set mastery:', err);
      setCompletionError(true);
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
    }
  };

  const resetFilters = () => {
    setSearch('');
    setParams((prev) =>
      serializeState({ q: '', difficulty: '', status: '', category: '', sort: '', page: 1 }, prev),
    );
  };

  if (isLoading && !loadError) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }} aria-busy>
        <Skeleton variant="rounded" width={110} height={36} sx={{ mb: 2 }} />
        <Skeleton variant="rounded" height={190} sx={{ mb: 3, borderRadius: '12px' }} />
        <Skeleton variant="text" width={140} height={36} sx={{ mb: 1.5 }} />
        <Skeleton variant="rounded" height={6 * 48 + 110} sx={{ borderRadius: '9px' }} />
      </Container>
    );
  }

  if (loadError || !company) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
        <PageHeader title="Компания" back={{ to: '/companies', label: 'Компании' }} />
        <EmptyState
          icon={<BusinessIcon />}
          title={!notFound ? 'Не удалось загрузить компанию' : 'Компания не найдена'}
          description={
            !notFound
              ? 'Обновите страницу или попробуйте позже.'
              : 'Возможно, она была удалена или ссылка устарела.'
          }
          action={
            <Button variant="outlined" onClick={() => navigate('/companies')}>
              К списку компаний
            </Button>
          }
        />
      </Container>
    );
  }

  const filterCount = activeFilterCount(state);
  const selects = (
    <>
      <FormControl size="small" sx={{ minWidth: 140 }}>
        <InputLabel id="company-status">Статус</InputLabel>
        <Select
          labelId="company-status"
          label="Статус"
          value={state.status}
          onChange={(e) => update({ status: e.target.value as CompanyListState['status'] })}
        >
          <MenuItem value="">Любой</MenuItem>
          {STATUSES.map((s) => (
            <MenuItem key={s} value={s}>
              {STATUS_LABEL[s]}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
      <FormControl size="small" sx={{ minWidth: 140 }}>
        <InputLabel id="company-difficulty">Сложность</InputLabel>
        <Select
          labelId="company-difficulty"
          label="Сложность"
          value={state.difficulty}
          onChange={(e) => update({ difficulty: e.target.value as CompanyListState['difficulty'] })}
        >
          <MenuItem value="">Любая</MenuItem>
          <MenuItem value="easy">Лёгкий</MenuItem>
          <MenuItem value="medium">Средний</MenuItem>
          <MenuItem value="hard">Сложный</MenuItem>
        </Select>
      </FormControl>
      {categories.length > 1 && (
        <FormControl size="small" sx={{ minWidth: 150 }}>
          <InputLabel id="company-category">Раздел</InputLabel>
          <Select
            labelId="company-category"
            label="Раздел"
            value={categories.some((cat) => cat.id === state.category) ? state.category : ''}
            onChange={(e) => update({ category: e.target.value })}
          >
            <MenuItem value="">Все разделы</MenuItem>
            {categories.map((cat) => (
              <MenuItem key={cat.id} value={cat.id}>
                {cat.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
      <FormControl size="small" sx={{ minWidth: 160 }}>
        <InputLabel id="company-sort">Сортировка</InputLabel>
        <Select
          labelId="company-sort"
          label="Сортировка"
          value={state.sort}
          onChange={(e) => update({ sort: e.target.value as CompanyListState['sort'] })}
        >
          <MenuItem value="">{SORT_LABEL['']}</MenuItem>
          {SORTS.map((s) => (
            <MenuItem key={s} value={s}>
              {SORT_LABEL[s]}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    </>
  );

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <Button onClick={() => navigate('/companies')} sx={{ mb: 2 }}>
        ← Компании
      </Button>
      {(statusesError || completionError) && (
        <Alert severity="error" sx={{ mb: 2 }}>
          Не удалось загрузить или сохранить статус прохождения. Обновите страницу и попробуйте
          снова.
        </Alert>
      )}
      <CompanyHero
        company={company}
        counts={counts}
        byDifficulty={byDifficulty}
        progressReady={progressReady}
        status={state.status}
        onStatus={(status) => update({ status })}
        onStart={() => navigate(`${base}/setup`)}
        onQuick={requestQuick}
        startDisabled={!questions.length || statusesError}
      />
      {last && (
        <LastInterviewCard
          last={last}
          onResume={() => navigate(`${base}/${last.resumeIndex}`)}
          onResults={() => navigate(`${base}/results`)}
        />
      )}
      {company && questions.length > 0 && <MockInterviewCard companyId={company.id} companyName={company.name} />}

      <Stack direction="row" alignItems="baseline" gap={1.5} flexWrap="wrap" sx={{ mb: 1.5 }}>
        <Typography variant="h5" component="h2" sx={{ fontWeight: 700 }}>
          Вопросы
        </Typography>
        {commonCategory && (
          <Typography variant="caption" color="text.secondary">
            {commonCategory}
          </Typography>
        )}
      </Stack>
      <Box
        sx={{
          border: `1px solid ${c.border}`,
          borderRadius: '9px',
          overflow: 'hidden',
          bgcolor: c.panel,
        }}
      >
        {questions.length > 0 && (
          <Box sx={{ p: 1.5 }}>
            <FilterBar
              activeCount={filterCount}
              onReset={resetFilters}
              leading={
                <SearchInput value={search} onChange={setSearch} placeholder="Поиск по вопросам" />
              }
            >
              {selects}
            </FilterBar>
          </Box>
        )}
        <QuestionTableHead />
        <Box
          ref={listRef}
          sx={{
            minHeight:
              filtered.length > PAGE_SIZE && reserved.key === filterKey ? reserved.height : 0,
          }}
        >
          {questions.length === 0 ? (
            <EmptyState
              icon={<QuizIcon />}
              title="Нет доступных вопросов"
              description="Для этой компании вопросы пока не добавлены."
            />
          ) : filtered.length === 0 ? (
            <Box sx={{ p: 2 }}>
              <EmptyState
                compact
                icon={<SearchOffIcon />}
                title={
                  state.status === 'fav' && !state.q
                    ? 'В избранном пока пусто'
                    : 'Вопросы не найдены'
                }
                description={
                  state.status === 'fav' && !state.q
                    ? 'Отмечайте вопросы звёздочкой, чтобы вернуться к ним позже.'
                    : 'Попробуйте изменить запрос или фильтры.'
                }
                action={
                  <Button variant="outlined" onClick={resetFilters}>
                    Сбросить фильтры
                  </Button>
                }
              />
            </Box>
          ) : (
            visible.map((question) => (
              <QuestionRow
                key={question.id}
                question={question}
                showCategory={!commonCategory}
                level={levelOf(question.id)}
                due={progress.due.has(question.id)}
                score={scoreOf(session?.results[question.id])}
                favorite={favorites.has(question.id)}
                statusDisabled={Boolean(pendingIds[question.id]) || !progressReady}
                onLevel={(next) => void handleSetLevel(question.id, next)}
                onFavorite={() =>
                  toggleFavorite.mutate({ id: question.id, on: !favorites.has(question.id) })
                }
              />
            ))
          )}
        </Box>
        {questions.length > 0 && (
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ px: 2, py: 0.75, borderTop: `1px solid ${c.border}` }}
          >
            <Typography variant="caption" color="text.secondary" aria-live="polite">
              {filtered.length
                ? `${start + 1}–${Math.min(start + PAGE_SIZE, filtered.length)} из ${filtered.length}`
                : '0 вопросов'}
              {filtered.length !== questions.length &&
                filtered.length > 0 &&
                ` (всего ${questions.length})`}
            </Typography>
            {pageCount > 1 && (
              <Box>
                <IconButton
                  aria-label="Предыдущая страница"
                  disabled={visiblePage <= 1}
                  onClick={() => update({ page: visiblePage - 1 })}
                >
                  <ChevronLeft />
                </IconButton>
                <IconButton
                  aria-label="Следующая страница"
                  disabled={visiblePage >= pageCount}
                  onClick={() => update({ page: visiblePage + 1 })}
                >
                  <ChevronRight />
                </IconButton>
              </Box>
            )}
          </Stack>
        )}
      </Box>

      <ConfirmDialog
        open={confirmQuick !== null}
        title="Начать новое собеседование?"
        description={
          last
            ? `Незавершённое собеседование (отвечено ${last.answered} из ${last.total}) будет заменено новым.`
            : undefined
        }
        confirmText="Начать заново"
        onClose={() => setConfirmQuick(null)}
        onConfirm={() => {
          const kind = confirmQuick;
          setConfirmQuick(null);
          if (kind) runQuick(kind);
        }}
      />
    </Container>
  );
};
