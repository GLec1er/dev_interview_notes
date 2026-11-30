import { useEffect, useMemo, useState } from 'react';
import { Box, Button, CircularProgress, Container, IconButton, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import {
  CheckCircle as CheckCircleIcon,
  CheckCircleOutline as CheckCircleOutlineIcon,
  PlayArrowRounded as PlayArrowIcon,
  QuizOutlined as QuizIcon,
  SearchOff as SearchOffIcon,
  BusinessOutlined as BusinessIcon,
} from '@mui/icons-material';
import { useNavigate, useParams } from 'react-router-dom';
import { EmptyState, PageHeader, QuestionCard, SearchInput } from '../components/ui';
import { companyService } from '../services/companyService';
import { questionCompletionService } from '../services/questionCompletionService';
import { radius, useTokens } from '../theme/tokens';
import { getCompanyLevelLabel, plural } from '../utils/difficulty';
import type { Company, Question } from '../types';
import { CompanyLogo } from './CompaniesPage/CompanyLogo';

interface LoadedData {
  key: string;
  company: Company | null;
  questions: Question[];
  completed: Record<string, boolean>;
  error: boolean;
}

export const CompanyQuestionsPage = () => {
  const navigate = useNavigate();
  const { companyId } = useParams<{ companyId: string }>();
  const { c } = useTokens();

  const [data, setData] = useState<LoadedData | null>(null);
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const isLoading = !data || data.key !== companyId;

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const [companyData, questionsData] = await Promise.all([
          companyService.getCompany(companyId),
          companyService.getCompanyQuestions(companyId, 1, 1000),
        ]);
        const items: Question[] = questionsData.items || [];
        const statuses = await Promise.all(
          items.map((q) =>
            questionCompletionService
              .isQuestionCompleted(q.id)
              .then((result) => result.is_completed)
              .catch(() => false),
          ),
        );
        if (cancelled) return;
        const completed: Record<string, boolean> = {};
        items.forEach((q, i) => {
          completed[q.id] = statuses[i];
        });
        setData({ key: companyId, company: companyData, questions: items, completed, error: false });
      } catch (error) {
        console.error('Failed to load data:', error);
        if (!cancelled) setData({ key: companyId, company: null, questions: [], completed: {}, error: true });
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
    if (!query) return questions;
    return questions.filter((q) => q.title.toLowerCase().includes(query));
  }, [questions, debouncedSearch]);

  // Номер вопроса берётся из полного списка, чтобы при поиске он совпадал с порядком в режиме собеседования.
  const positionById = useMemo(() => {
    const map: Record<string, number> = {};
    questions.forEach((q, i) => {
      map[q.id] = i + 1;
    });
    return map;
  }, [questions]);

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
      <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
          <CircularProgress size={28} />
        </Box>
      </Container>
    );
  }

  if (!company) {
    return (
      <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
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

  const levelLabel = getCompanyLevelLabel(company.level);

  return (
    <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
      <PageHeader
        back={{ to: '/companies', label: 'Компании' }}
        eyebrow={
          [levelLabel, `${questions.length} ${plural(questions.length, ['вопрос', 'вопроса', 'вопросов'])}`]
            .filter(Boolean)
            .join(' · ')
        }
        title={
          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.5, maxWidth: '100%' }}>
            <CompanyLogo logoUrl={company.logo_url} size={40} />
            <Box component="span" sx={{ minWidth: 0 }}>
              {company.name}
            </Box>
          </Box>
        }
        description={company.description}
        actions={
          <Button
            variant="contained"
            size="large"
            startIcon={<PlayArrowIcon />}
            onClick={() => handleStartInterview(0)}
            disabled={questions.length === 0}
            sx={{ flexGrow: { xs: 1, sm: 0 } }}
          >
            Начать собеседование
          </Button>
        }
      />

      {questions.length > 0 && (
        <Box
          sx={{
            p: { xs: 2, sm: 2.5 },
            mb: 2,
            border: `1px solid ${c.border}`,
            borderRadius: `${radius.lg}px`,
            backgroundColor: c.surface,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={2} sx={{ mb: 1.25 }}>
            <Typography variant="body2" sx={{ color: c.textMuted }}>
              Пройдено{' '}
              <Box component="span" sx={{ color: c.text, fontWeight: 600 }}>
                {completedCount}
              </Box>{' '}
              из {questions.length}
            </Typography>
            <Typography variant="body2" sx={{ color: c.textSubtle, fontVariantNumeric: 'tabular-nums' }}>
              {completionPercent}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={completionPercent}
            aria-label={`Пройдено ${completedCount} из ${questions.length}`}
            sx={{ height: 4, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
          />
        </Box>
      )}

      {questions.length > 0 && (
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Поиск по вопросам компании"
          sx={{ mb: 2, maxWidth: { sm: 420 } }}
        />
      )}

      {questions.length === 0 ? (
        <EmptyState
          icon={<QuizIcon />}
          title="Нет доступных вопросов"
          description="Для этой компании вопросы пока не добавлены."
        />
      ) : filteredQuestions.length === 0 ? (
        <EmptyState compact icon={<SearchOffIcon />} title="Вопросы не найдены" description="Попробуйте изменить запрос." />
      ) : (
        <Stack spacing={1}>
          {filteredQuestions.map((question) => {
            const isCompleted = Boolean(completedMap[question.id]);
            const label = isCompleted ? 'Снять отметку «Выполнено»' : 'Отметить как выполненный';
            return (
              <QuestionCard
                key={question.id}
                question={question}
                index={positionById[question.id]}
                showCompany={false}
                actions={
                  <Tooltip title={label}>
                    <span>
                      <IconButton
                        aria-label={label}
                        aria-pressed={isCompleted}
                        onClick={() => handleToggleCompletion(question.id)}
                        disabled={Boolean(pendingIds[question.id])}
                        sx={{ width: 36, height: 36, color: isCompleted ? c.success : c.textSubtle, '&:hover': { color: c.success } }}
                      >
                        {isCompleted ? <CheckCircleIcon fontSize="small" /> : <CheckCircleOutlineIcon fontSize="small" />}
                      </IconButton>
                    </span>
                  </Tooltip>
                }
              />
            );
          })}
        </Stack>
      )}
    </Container>
  );
};
