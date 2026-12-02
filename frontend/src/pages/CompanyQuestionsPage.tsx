import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Container, FormControl, IconButton, InputLabel, LinearProgress, MenuItem, Select, Stack, Tooltip, Typography } from '@mui/material';
import {
  CheckCircle as CheckCircleIcon,
  RadioButtonUnchecked as CheckCircleOutlineIcon,
  PlayArrowRounded as PlayArrowIcon,
  QuizOutlined as QuizIcon,
  SearchOff as SearchOffIcon,
  BusinessOutlined as BusinessIcon,
  ChevronLeft, ChevronRight,
} from '@mui/icons-material';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { EmptyState, PageHeader, SearchInput } from '../components/ui';
import { companyService } from '../services/companyService';
import { questionCompletionService } from '../services/questionCompletionService';
import { useTokens, wideFrame } from '../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../utils/difficulty';
import type { Company, Question } from '../types';
import { CompanyLogo } from './CompaniesPage/CompanyLogo';

interface LoadedData {
  key: string;
  company: Company | null;
  questions: Question[];
  completed: Record<string, boolean>;
  error: boolean;
  statusesError: boolean;
}

export const CompanyQuestionsPage = () => {
  const navigate = useNavigate();
  const { companyId } = useParams<{ companyId: string }>();
  const { c, mode } = useTokens();

  const [data, setData] = useState<LoadedData | null>(null);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [completionError, setCompletionError] = useState(false);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);
  const [reservedListHeight, setReservedListHeight] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const isLoading = !data || data.key !== companyId;

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [companyData, questionsData] = await Promise.all([
          companyService.getCompany(companyId),
          companyService.getAllCompanyQuestions(companyId),
        ]);
        const items: Question[] = questionsData.items || [];
        const statuses = await Promise.all(
          items.map((q) =>
            questionCompletionService
              .isQuestionCompleted(q.id)
              .then((result) => result.is_completed)
              .catch(() => null),
          ),
        );
        if (cancelled) return;
        const completed: Record<string, boolean> = {};
        items.forEach((q, i) => {
          completed[q.id] = statuses[i] === true;
        });
        setData({ key: companyId, company: companyData, questions: items, completed, error: false, statusesError: statuses.some(status => status === null) });
      } catch (error) {
        console.error('Failed to load data:', error);
        if (!cancelled) setData({ key: companyId, company: null, questions: [], completed: {}, error: true, statusesError: false });
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const company = isLoading ? null : data.company;
  const questions = useMemo(() => (isLoading ? [] : data.questions), [isLoading, data]);
  const completedMap = isLoading ? {} : data.completed;

  const filteredQuestions = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase();
    return questions.filter((q) => (!query || q.title.toLowerCase().includes(query)) && (!difficulty || q.difficulty?.toLowerCase() === difficulty));
  }, [questions, debouncedSearch, difficulty]);

  const pageSize = 6;
  const pageCount = Math.max(1, Math.ceil(filteredQuestions.length / pageSize));
  const visiblePage = Math.min(page, pageCount);
  const start = (visiblePage - 1) * pageSize;
  const visibleQuestions = filteredQuestions.slice(start, start + pageSize);
  useLayoutEffect(() => {
    if (!isLoading && filteredQuestions.length && listRef.current) {
      const height = Math.ceil(listRef.current.scrollHeight);
      setReservedListHeight(previous => Math.max(previous, height));
    }
  }, [isLoading, visiblePage, filteredQuestions, reservedListHeight]);

  useEffect(() => {
    const resetHeight = () => setReservedListHeight(0);
    window.addEventListener('resize', resetHeight);
    return () => window.removeEventListener('resize', resetHeight);
  }, []);

  const categoryIds = new Set(questions.map(question => question.category_id).filter(Boolean));
  const commonCategory = categoryIds.size === 1 ? questions.find(question => question.category?.name)?.category?.name : undefined;
  const completedCount = questions.filter((q) => completedMap[q.id]).length;
  const completionPercent = questions.length > 0 ? Math.round((completedCount / questions.length) * 100) : 0;

  const handleStartInterview = (index: number) => {
    navigate(`/companies/${companyId}/interview/${index}`);
  };

  const handleToggleCompletion = async (questionId: string) => {
    if (!data) return;
    const wasCompleted = Boolean(data.completed[questionId]);
    setPendingIds((prev) => ({ ...prev, [questionId]: true }));
    try {
      if (wasCompleted) {
        await questionCompletionService.unmarkQuestionComplete(questionId);
      } else {
        await questionCompletionService.markQuestionComplete(questionId);
      }
      setData((prev) => (prev ? { ...prev, completed: { ...prev.completed, [questionId]: !wasCompleted } } : prev));
    } catch (err) {
      console.error('Failed to toggle completion:', err);
      setCompletionError(true);
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[questionId];
        return next;
      });
    }
  };

  if (isLoading) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
          <CircularProgress size={28} />
        </Box>
      </Container>
    );
  }

  if (!company) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
        <PageHeader title="Компания" back={{ to: '/companies', label: 'Компании' }} />
        <EmptyState
          icon={<BusinessIcon />}
          title={data.error ? 'Не удалось загрузить компанию' : 'Компания не найдена'}
          description={data.error ? 'Обновите страницу или попробуйте позже.' : 'Возможно, она была удалена или ссылка устарела.'}
          action={
            <Button variant="outlined" onClick={() => navigate('/companies')}>
              К списку компаний
            </Button>
          }
        />
      </Container>
    );
  }

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <Button onClick={() => navigate('/companies')} sx={{ mb: 2 }}>← Компании</Button>
      {(data.statusesError || completionError) && <Alert severity="error" sx={{ mb: 2 }}>Не удалось загрузить или сохранить статус прохождения. Обновите страницу и попробуйте снова.</Alert>}
      <Box sx={{ mb: 4, border: `1px solid ${c.border}`, borderRadius: '12px', bgcolor: mode === 'dark' ? '#24201d' : '#fffdfa', display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1fr) minmax(250px, 30%)' }, overflow: 'hidden' }}>
        <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ p: { xs: 2, md: 3 }, minWidth: 0 }}>
          <CompanyLogo company={company} size={64} />
          <Box sx={{ minWidth: 0 }}><Typography component="h1" sx={{ fontSize: { xs: '1.8rem', md: '2.5rem' }, lineHeight: 1.05, fontWeight: 750, letterSpacing: '-.04em', overflowWrap: 'anywhere' }}>{company.name}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: '60ch', overflowWrap: 'anywhere' }}>{company.description}</Typography></Box>
        </Stack>
        <Box sx={{ p: 2, bgcolor: mode === 'dark' ? '#2d2521' : '#f7f1e9', borderLeft: { md: `1px solid ${c.border}` }, borderTop: { xs: `1px solid ${c.border}`, md: 0 } }}>
          <Stack direction="row" justifyContent="space-between" gap={2}><Typography variant="caption" color="text.secondary">Прогресс</Typography><Typography variant="caption" sx={{ fontWeight: 700 }}>{completedCount} из {questions.length}</Typography></Stack>
          <LinearProgress variant="determinate" value={completionPercent} aria-label={`Пройдено ${completedCount} из ${questions.length}`} sx={{ my: 1.25, height: 5, bgcolor: mode === 'dark' ? '#45372f' : '#e2d9cf', '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }} />
          <Button variant="contained" fullWidth startIcon={<PlayArrowIcon />} disabled={!questions.length || data.statusesError} onClick={() => handleStartInterview(Math.max(0, questions.findIndex(q => !completedMap[q.id])))} sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}>Начать собеседование</Button>
        </Box>
      </Box>
      <Stack direction="row" alignItems="baseline" gap={1.5} flexWrap="wrap" sx={{ mb: 1.5 }}><Typography variant="h5" component="h2" sx={{ fontWeight: 700 }}>Вопросы</Typography>{commonCategory && <Typography variant="caption" color="text.secondary">{commonCategory}</Typography>}</Stack>
      <Box sx={{ border: `1px solid ${c.border}`, borderRadius: '9px', overflow: 'hidden', bgcolor: mode === 'dark' ? '#24201d' : '#fffdfa' }}>
        {questions.length > 0 && <Stack direction="row" spacing={1} sx={{ p: 1.5, alignItems: 'center', '& > :first-of-type': { flex: 1, maxWidth: 360, minWidth: 0 } }}><SearchInput value={search} onChange={value => { setSearch(value); setPage(1); }} placeholder="Поиск по вопросам" /><FormControl size="small" sx={{ minWidth: { xs: 118, sm: 145 } }}><InputLabel id="company-difficulty">Сложность</InputLabel><Select labelId="company-difficulty" label="Сложность" value={difficulty} onChange={e => { setDifficulty(e.target.value); setPage(1); }}><MenuItem value="">Любая</MenuItem><MenuItem value="easy">Лёгкий</MenuItem><MenuItem value="medium">Средний</MenuItem><MenuItem value="hard">Сложный</MenuItem></Select></FormControl></Stack>}
        <Box aria-hidden sx={{ display: { xs: 'none', sm: 'grid' }, gridTemplateColumns: 'minmax(0,1fr) 120px 58px', gap: 1.5, px: 2, py: 1, fontSize: '.75rem', color: c.textMuted, bgcolor: mode === 'dark' ? '#2d2521' : '#f7f1e9', borderBlock: `1px solid ${c.border}` }}><span>Вопрос</span><span>Сложность</span><span>Статус</span></Box>
        <Box ref={listRef} sx={{ minHeight: questions.length ? { xs: Math.max(6 * 60, reservedListHeight), sm: Math.max(6 * 44, reservedListHeight) } : 0 }}>
        {questions.length === 0 ? <EmptyState icon={<QuizIcon />} title="Нет доступных вопросов" description="Для этой компании вопросы пока не добавлены." /> : filteredQuestions.length === 0 ? <EmptyState compact icon={<SearchOffIcon />} title="Вопросы не найдены" description="Попробуйте изменить запрос." /> : visibleQuestions.map((question) => {
          const isCompleted = Boolean(completedMap[question.id]);
          const label = isCompleted ? 'Снять отметку «Выполнено»' : 'Отметить как выполненный';
          const color = getDifficultyColors(question.difficulty, mode).fg;
          return <Box key={question.id} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) 44px', sm: 'minmax(0,1fr) 120px 58px' }, gridTemplateAreas: { xs: '"title status" "difficulty status"', sm: '"title difficulty status"' }, alignItems: 'center', gap: { xs: .5, sm: 1.5 }, px: 2, py: { xs: .75, sm: .25 }, minHeight: { xs: 60, sm: 44 }, borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 }, '&:hover': { bgcolor: c.surfaceHover } }}>
            <Box sx={{ gridArea: 'title', minWidth: 0 }}><Typography component={RouterLink} to={`/questions/${question.id}`} sx={{ color: c.text, fontSize: '.875rem', fontWeight: 650, textDecoration: 'none', overflowWrap: 'anywhere', '&:hover': { color: c.accent, textDecoration: 'underline' }, '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 } }}>{question.title}</Typography>{!commonCategory && question.category?.name && <Typography variant="caption" sx={{ display: 'block', color: c.textMuted }}>{question.category.name}</Typography>}</Box>
            <Stack direction="row" spacing={.75} alignItems="center" sx={{ gridArea: 'difficulty', color }}><Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor' }} /><Typography variant="caption">{getDifficultyLabel(question.difficulty)}</Typography></Stack>
            <Tooltip title={label}><span style={{ gridArea: 'status', justifySelf: 'center' }}><IconButton aria-label={label} aria-pressed={isCompleted} onClick={() => handleToggleCompletion(question.id)} disabled={Boolean(pendingIds[question.id])} sx={{ width: 36, height: 36, color: isCompleted ? c.accent : c.textSubtle, '&.Mui-focusVisible': { outline: `2px solid ${c.accent}`, outlineOffset: 1 } }}>{isCompleted ? <CheckCircleIcon fontSize="small" /> : <CheckCircleOutlineIcon fontSize="small" />}</IconButton></span></Tooltip>
          </Box>;
        })}
        </Box>
        {questions.length > 0 && <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: .75, borderTop: `1px solid ${c.border}` }}><Typography variant="caption" color="text.secondary" aria-live="polite">{filteredQuestions.length ? `${start + 1}–${Math.min(start + pageSize, filteredQuestions.length)} из ${filteredQuestions.length}` : '0 вопросов'}</Typography><Box><IconButton aria-label="Предыдущая страница" disabled={visiblePage <= 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft /></IconButton><IconButton aria-label="Следующая страница" disabled={visiblePage >= pageCount} onClick={() => setPage(visiblePage + 1)}><ChevronRight /></IconButton></Box></Stack>}
      </Box>
    </Container>
  );
};
