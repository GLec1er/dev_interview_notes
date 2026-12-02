import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Container, FormControl, IconButton, InputLabel, LinearProgress, MenuItem, Select, Stack, Tooltip, Typography } from '@mui/material';
import {
  CheckCircle as CheckCircleIcon,
  CheckCircleOutline as CheckCircleOutlineIcon,
  PlayArrowRounded as PlayArrowIcon,
  QuizOutlined as QuizIcon,
  SearchOff as SearchOffIcon,
  BusinessOutlined as BusinessIcon,
} from '@mui/icons-material';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { DifficultyChip, EmptyState, PageHeader, SearchInput } from '../components/ui';
import { companyService } from '../services/companyService';
import { questionCompletionService } from '../services/questionCompletionService';
import { radius, useTokens, wideFrame } from '../theme/tokens';
import { plural } from '../utils/difficulty';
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
  const { c } = useTokens();

  const [data, setData] = useState<LoadedData | null>(null);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [completionError, setCompletionError] = useState(false);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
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

  // Номер вопроса берётся из полного списка, чтобы при поиске он совпадал с порядком в режиме собеседования.
  const positionById = useMemo(() => {
    const map: Record<string, number> = {};
    questions.forEach((q, i) => {
      map[q.id] = i + 1;
    });
    return map;
  }, [questions]);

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
      <Box sx={{ p: { xs: 2, md: 3 }, mb: 3, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, bgcolor: c.surface, display: 'flex', flexDirection: { xs: 'column', md: 'row' }, gap: 3, alignItems: { md: 'center' } }}>
        <CompanyLogo company={company} size={72} />
        <Box sx={{ flex: 1, minWidth: 0 }}><Typography variant="h4" component="h1" sx={{ overflowWrap: 'anywhere' }}>{company.name}</Typography><Typography color="text.secondary">{company.description}</Typography><Typography variant="body2">{questions.length} {plural(questions.length, ['вопрос', 'вопроса', 'вопросов'])}</Typography></Box>
        <Box sx={{ minWidth: { md: 250 } }}><Typography variant="body2">Пройдено {completedCount} из {questions.length} · {completionPercent}%</Typography><LinearProgress variant="determinate" value={completionPercent} sx={{ my: 1.5, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }} /><Button variant="contained" fullWidth startIcon={<PlayArrowIcon />} disabled={!questions.length || data.statusesError} onClick={() => handleStartInterview(Math.max(0, questions.findIndex(q => !completedMap[q.id])))}>Начать собеседование</Button></Box>
      </Box>
      {questions.length > 0 && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2 }}><SearchInput value={search} onChange={setSearch} placeholder="Поиск по вопросам компании" /><FormControl size="small" sx={{ minWidth: 180 }}><InputLabel id="company-difficulty">Сложность</InputLabel><Select labelId="company-difficulty" label="Сложность" value={difficulty} onChange={e => setDifficulty(e.target.value)}><MenuItem value="">Любая</MenuItem><MenuItem value="easy">Лёгкий</MenuItem><MenuItem value="medium">Средний</MenuItem><MenuItem value="hard">Сложный</MenuItem></Select></FormControl></Stack>}

      {commonCategory && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Категория: {commonCategory}</Typography>}
      {questions.length === 0 ? (
        <EmptyState
          icon={<QuizIcon />}
          title="Нет доступных вопросов"
          description="Для этой компании вопросы пока не добавлены."
        />
      ) : filteredQuestions.length === 0 ? (
        <EmptyState compact icon={<SearchOffIcon />} title="Вопросы не найдены" description="Попробуйте изменить запрос." />
      ) : (
        <Box sx={{ border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, overflow: 'hidden', bgcolor: c.surface }}>
          {filteredQuestions.map((question) => {
            const isCompleted = Boolean(completedMap[question.id]);
            const label = isCompleted ? 'Снять отметку «Выполнено»' : 'Отметить как выполненный';
            return <Box key={question.id} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr) auto', md: '40px minmax(0,2fr) minmax(100px,1fr) 120px auto' }, alignItems: 'center', gap: 1.5, p: 2, borderBottom: `1px solid ${c.border}` }}>
              <Typography sx={{ display: { xs: 'none', md: 'block' }, color: c.textMuted }}>{positionById[question.id]}</Typography>
              <Box sx={{ minWidth: 0 }}><Typography component={RouterLink} to={`/questions/${question.id}`} sx={{ color: c.text, fontWeight: 650, overflowWrap: 'anywhere' }}>{question.title}</Typography><Box sx={{ display: { xs: 'flex', md: 'none' }, gap: 1, mt: 1, alignItems: 'center', flexWrap: 'wrap' }}><Typography variant="caption">{commonCategory ? '' : question.category?.name}</Typography><DifficultyChip difficulty={question.difficulty} /></Box></Box>
              <Typography variant="body2" sx={{ display: { xs: 'none', md: 'block' } }}>{commonCategory ? '' : question.category?.name || '—'}</Typography><Box sx={{ display: { xs: 'none', md: 'block' } }}><DifficultyChip difficulty={question.difficulty} /></Box>
              <Tooltip title={label}><span><IconButton aria-label={label} aria-pressed={isCompleted} onClick={() => handleToggleCompletion(question.id)} disabled={Boolean(pendingIds[question.id])} sx={{ color: isCompleted ? c.success : c.textSubtle }}>{isCompleted ? <CheckCircleIcon fontSize="small" /> : <CheckCircleOutlineIcon fontSize="small" />}</IconButton></span></Tooltip>
            </Box>;
          })}
        </Box>
      )}
    </Container>
  );
};
