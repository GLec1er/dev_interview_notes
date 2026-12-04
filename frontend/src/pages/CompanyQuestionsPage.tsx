import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Container, FormControl, IconButton, InputLabel, MenuItem, Select, Skeleton, Stack, Typography } from '@mui/material';
import {
  PlayArrowRounded as PlayArrowIcon,
  QuizOutlined as QuizIcon,
  SearchOff as SearchOffIcon,
  BusinessOutlined as BusinessIcon,
  ChevronLeft, ChevronRight,
} from '@mui/icons-material';
import { isAxiosError } from 'axios';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { EmptyState, PageHeader, SearchInput } from '../components/ui';
import { useCompany, useCompanyQuestions } from '../queries/companies';
import { useProgress, useSetMastery } from '../queries/progress';
import { MasteryIconButton } from '../components/ui/Mastery';
import type { MasteryLevel } from '../types';
import { useTokens, wideFrame } from '../theme/tokens';
import { getDifficultyColors, getDifficultyLabel } from '../utils/difficulty';
import type { Question } from '../types';
import { CompanyLogo } from './CompaniesPage/CompanyLogo';
import { CompanyFunnel } from '../components/achievements/CompanyFunnel';
import { PassCard } from '../components/achievements/PassCard';
import { toOfferInfo } from '../components/achievements/companies';
import { BadgeUnlockDialog } from '../components/achievements/BadgeUnlockDialog';
import { useAchievements, useBadgeCelebration } from '../components/achievements/useAchievements';

const NO_QUESTIONS: Question[] = [];

export const CompanyQuestionsPage = () => {
  const navigate = useNavigate();
  const { companyId } = useParams<{ companyId: string }>();
  const { c, mode } = useTokens();

  const companyQuery = useCompany(companyId);
  const questionsQuery = useCompanyQuestions(companyId);
  const progress = useProgress();
  const setMastery = useSetMastery();
  const achievements = useAchievements();
  const celebration = useBadgeCelebration(achievements.celebratable, achievements.ready);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [completionError, setCompletionError] = useState(false);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLDivElement>(null);
  const [reservedListHeight, setReservedListHeight] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const isLoading = companyQuery.isPending || questionsQuery.isPending;
  const loadError = companyQuery.isError || questionsQuery.isError;
  const notFound = isAxiosError(companyQuery.error) && companyQuery.error.response?.status === 404;
  const statusesError = progress.isError;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const company = companyQuery.data ?? null;
  const questions = questionsQuery.data?.items ?? NO_QUESTIONS;
  const completed = progress.completed;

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
  const completedCount = questions.filter((q) => completed.has(q.id)).length;

  const handleStartInterview = () => {
    navigate(`/companies/${companyId}/interview/setup`);
  };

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

  if (isLoading && !loadError) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }} aria-busy>
        <Skeleton variant="rounded" width={110} height={36} sx={{ mb: 2 }} />
        <Skeleton variant="rounded" height={150} sx={{ mb: 4, borderRadius: '12px' }} />
        <Skeleton variant="text" width={140} height={36} sx={{ mb: 1.5 }} />
        <Skeleton variant="rounded" height={6 * 44 + 90} sx={{ borderRadius: '9px' }} />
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
          description={!notFound ? 'Обновите страницу или попробуйте позже.' : 'Возможно, она была удалена или ссылка устарела.'}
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
      {(statusesError || completionError) && <Alert severity="error" sx={{ mb: 2 }}>Не удалось загрузить или сохранить статус прохождения. Обновите страницу и попробуйте снова.</Alert>}
      <Box sx={{ mb: 4, border: `1px solid ${c.border}`, borderRadius: '12px', bgcolor: c.panel, display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'minmax(0,1fr) minmax(320px, 38%)', lg: 'minmax(0,1fr) auto minmax(340px, 32%)' }, overflow: 'hidden' }}>
        <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ p: { xs: 2, md: 3 }, minWidth: 0 }}>
          <CompanyLogo company={company} size={64} />
          <Box sx={{ minWidth: 0 }}><Typography component="h1" sx={{ fontSize: { xs: '1.8rem', md: '2.5rem' }, lineHeight: 1.05, fontWeight: 750, letterSpacing: '-.04em', overflowWrap: 'anywhere' }}>{company.name}</Typography><Typography variant="body2" color="text.secondary" sx={{ mt: 1, maxWidth: '60ch', overflowWrap: 'anywhere' }}>{company.description}</Typography></Box>
        </Stack>
        <Box sx={{ display: { xs: 'none', lg: 'grid' }, placeItems: 'center', px: 3, py: 2.5 }}>
          <PassCard offer={toOfferInfo(company, questions.length)} unlocked={questions.length > 0 && completedCount >= questions.length} left={questions.length - completedCount} size="sm" />
        </Box>
        <Box sx={{ p: 2.5, bgcolor: c.panelHead, borderLeft: { md: `1px solid ${c.border}` }, borderTop: { xs: `1px solid ${c.border}`, md: 0 }, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2 }}>
          <Stack direction="row" justifyContent="space-between" gap={2}><Typography variant="caption" color="text.secondary">Путь к офферу</Typography><Typography variant="caption" sx={{ fontWeight: 700 }} aria-label={`Пройдено ${completedCount} из ${questions.length}`}>{completedCount} из {questions.length}</Typography></Stack>
          <CompanyFunnel done={completedCount} total={questions.length} />
          <Button variant="contained" fullWidth startIcon={<PlayArrowIcon />} disabled={!questions.length || statusesError} onClick={handleStartInterview} sx={{ bgcolor: c.accent, color: c.onAccent, '&:hover': { bgcolor: c.accentHover } }}>Начать собеседование</Button>
        </Box>
      </Box>
      <Stack direction="row" alignItems="baseline" gap={1.5} flexWrap="wrap" sx={{ mb: 1.5 }}><Typography variant="h5" component="h2" sx={{ fontWeight: 700 }}>Вопросы</Typography>{commonCategory && <Typography variant="caption" color="text.secondary">{commonCategory}</Typography>}</Stack>
      <Box sx={{ border: `1px solid ${c.border}`, borderRadius: '9px', overflow: 'hidden', bgcolor: c.panel }}>
        {questions.length > 0 && <Stack direction="row" spacing={1} sx={{ p: 1.5, alignItems: 'center', '& > :first-of-type': { flex: 1, maxWidth: 360, minWidth: 0 } }}><SearchInput value={search} onChange={value => { setSearch(value); setPage(1); }} placeholder="Поиск по вопросам" /><FormControl size="small" sx={{ minWidth: { xs: 118, sm: 145 } }}><InputLabel id="company-difficulty">Сложность</InputLabel><Select labelId="company-difficulty" label="Сложность" value={difficulty} onChange={e => { setDifficulty(e.target.value); setPage(1); }}><MenuItem value="">Любая</MenuItem><MenuItem value="easy">Лёгкий</MenuItem><MenuItem value="medium">Средний</MenuItem><MenuItem value="hard">Сложный</MenuItem></Select></FormControl></Stack>}
        <Box aria-hidden sx={{ display: { xs: 'none', sm: 'grid' }, gridTemplateColumns: 'minmax(0,1fr) 120px 58px', gap: 1.5, px: 2, py: 1, fontSize: '.75rem', color: c.textMuted, bgcolor: c.panelHead, borderBlock: `1px solid ${c.border}` }}><span>Вопрос</span><span>Сложность</span><span>Статус</span></Box>
        <Box ref={listRef} sx={{ minHeight: questions.length ? { xs: Math.max(6 * 60, reservedListHeight), sm: Math.max(6 * 44, reservedListHeight) } : 0 }}>
        {questions.length === 0 ? <EmptyState icon={<QuizIcon />} title="Нет доступных вопросов" description="Для этой компании вопросы пока не добавлены." /> : filteredQuestions.length === 0 ? <EmptyState compact icon={<SearchOffIcon />} title="Вопросы не найдены" description="Попробуйте изменить запрос." /> : visibleQuestions.map((question) => {
          const color = getDifficultyColors(question.difficulty, mode).fg;
          return <Box key={question.id} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) 44px', sm: 'minmax(0,1fr) 120px 58px' }, gridTemplateAreas: { xs: '"title status" "difficulty status"', sm: '"title difficulty status"' }, alignItems: 'center', gap: { xs: .5, sm: 1.5 }, px: 2, py: { xs: .75, sm: .25 }, minHeight: { xs: 60, sm: 44 }, borderBottom: `1px solid ${c.border}`, '&:last-of-type': { borderBottom: 0 }, '&:hover': { bgcolor: c.surfaceHover } }}>
            <Box sx={{ gridArea: 'title', minWidth: 0 }}><Typography component={RouterLink} to={`/questions/${question.id}`} sx={{ color: c.text, fontSize: '.875rem', fontWeight: 650, textDecoration: 'none', overflowWrap: 'anywhere', '&:hover': { color: c.accent, textDecoration: 'underline' }, '&:focus-visible': { outline: `2px solid ${c.accent}`, outlineOffset: 3 } }}>{question.title}</Typography>{!commonCategory && question.category?.name && <Typography variant="caption" sx={{ display: 'block', color: c.textMuted }}>{question.category.name}</Typography>}</Box>
            <Stack direction="row" spacing={.75} alignItems="center" sx={{ gridArea: 'difficulty', color }}><Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'currentColor' }} /><Typography variant="caption">{getDifficultyLabel(question.difficulty)}</Typography></Stack>
            <Box sx={{ gridArea: 'status', justifySelf: 'center' }}><MasteryIconButton size={36} level={progress.levelOf(question.id)} disabled={Boolean(pendingIds[question.id]) || !progress.isSuccess} onSelect={(next) => void handleSetLevel(question.id, next)} /></Box>
          </Box>;
        })}
        </Box>
        {questions.length > 0 && <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2, py: .75, borderTop: `1px solid ${c.border}` }}><Typography variant="caption" color="text.secondary" aria-live="polite">{filteredQuestions.length ? `${start + 1}–${Math.min(start + pageSize, filteredQuestions.length)} из ${filteredQuestions.length}` : '0 вопросов'}</Typography><Box><IconButton aria-label="Предыдущая страница" disabled={visiblePage <= 1} onClick={() => setPage(visiblePage - 1)}><ChevronLeft /></IconButton><IconButton aria-label="Следующая страница" disabled={visiblePage >= pageCount} onClick={() => setPage(visiblePage + 1)}><ChevronRight /></IconButton></Box></Stack>}
      </Box>
      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Container>
  );
};
