import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Container, Grid, Skeleton } from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  MapOutlined as MapIcon,
  SearchOff as SearchOffIcon,
} from '@mui/icons-material';
import type { RoadmapDetail as RoadmapDetailData, RoadmapListResponse } from '../../services/roadmapService';
import { useProfessions, useRoadmapDetails, useRoadmaps } from '../../queries/roadmaps';
import { useProgress, useToggleCompleted } from '../../queries/progress';
import { EmptyState, PageHeader } from '../../components/ui';
import { layout, radius, wideFrame } from '../../theme/tokens';
import { RoadmapCard } from './RoadmapCard';
import { RoadmapDetail } from './RoadmapDetail';
import { RoadmapFilters } from './RoadmapFilters';
import { buildSteps, getProgress } from './roadmapUtils';
import { bitSay } from '../../components/ui/bitVoice';
import { openLine, professionLine, stepLine, toggleLine } from './bitRoadmap';

const toggleInSet = (set: Set<string>, value: string, include: boolean): Set<string> => {
  const next = new Set(set);
  if (include) next.add(value);
  else next.delete(value);
  return next;
};

const NONE: RoadmapListResponse[] = [];

export const RoadmapsPage = () => {
  const navigate = useNavigate();
  const detailRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const roadmapsQuery = useRoadmaps();
  const professionsQuery = useProfessions();
  const progress = useProgress();
  const toggleCompleted = useToggleCompleted();
  const roadmaps = roadmapsQuery.data ?? NONE;
  const professions = professionsQuery.data ?? [];
  const loading = roadmapsQuery.isPending;
  const listError = roadmapsQuery.isError ? 'Ошибка при загрузке роадмапов. Пожалуйста, попробуйте позже.' : null;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProfession, setSelectedProfession] = useState('');

  // Детали открытых роадмапов лежат в кэше запросов; карточки уже открытых показывают прогресс.
  const [openedSlugs, setOpenedSlugs] = useState<string[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const [pendingItems, setPendingItems] = useState<Set<string>>(new Set());

  const detailQueries = useRoadmapDetails(openedSlugs);
  const details = useMemo(() => {
    const done = progress.completed;
    const map: Record<string, RoadmapDetailData> = {};
    openedSlugs.forEach((slug, i) => {
      const data = detailQueries[i]?.data;
      if (data) map[slug] = { ...data, items: data.items.map((item) => ({ ...item, is_completed: done.has(item.id) })) };
    });
    return map;
  }, [openedSlugs, detailQueries, progress.completed]);
  const selectedIndex = selectedSlug ? openedSlugs.indexOf(selectedSlug) : -1;
  const selectedQuery = selectedIndex >= 0 ? detailQueries[selectedIndex] : undefined;
  const loadingSlug = selectedSlug && selectedQuery?.isPending ? selectedSlug : null;
  const detailError = actionError ?? (selectedQuery?.isError ? 'Не удалось загрузить роадмап. Пожалуйста, попробуйте позже.' : null);

  useEffect(() => {
    if (!selectedSlug || !details[selectedSlug]) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    detailRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    detailRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [selectedSlug, Boolean(selectedSlug && details[selectedSlug])]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredRoadmaps = useMemo(() => {
    let filtered = roadmaps;
    if (selectedProfession) {
      filtered = filtered.filter((rm) => rm.profession.toLowerCase() === selectedProfession.toLowerCase());
    }
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (rm) =>
          rm.title.toLowerCase().includes(query) ||
          rm.profession.toLowerCase().includes(query) ||
          (rm.description && rm.description.toLowerCase().includes(query)),
      );
    }
    return filtered;
  }, [roadmaps, searchQuery, selectedProfession]);

  const selectedRoadmap = selectedSlug ? details[selectedSlug] ?? null : null;
  const progressReady = !progress.isLoading;
  const steps = useMemo(() => (selectedRoadmap ? buildSteps(selectedRoadmap.items, selectedRoadmap.steps) : []), [selectedRoadmap]);

  const handleRetry = () => {
    void roadmapsQuery.refetch();
    void professionsQuery.refetch();
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedProfession('');
  };

  const handleOpenRoadmap = (slug: string, opener: HTMLElement) => {
    if (loadingSlug) return;
    returnFocusRef.current = opener;
    setActionError(null);
    const existing = detailQueries[openedSlugs.indexOf(slug)];
    if (existing?.isError) void existing.refetch();
    setOpenedSlugs((prev) => (prev.includes(slug) ? prev : [...prev, slug]));
    setSelectedSlug(slug);
  };

  // Раскрытый шаг по умолчанию — текущий; считается один раз, когда детали и прогресс загружены.
  if (selectedRoadmap && progressReady && expandedFor !== selectedSlug) {
    const available = buildSteps(selectedRoadmap.items, selectedRoadmap.steps);
    const current = available.find((step) => step.status === 'current') ?? available[0];
    setExpandedFor(selectedSlug);
    setExpandedSteps(new Set(current ? [current.id] : []));
  }

  // Открыли роадмап (детали и прогресс готовы) — Бит рассказывает, где мы на маршруте
  useEffect(() => {
    if (!expandedFor || !selectedRoadmap || expandedFor !== selectedRoadmap.slug) return;
    const line = openLine(selectedRoadmap.title, steps);
    bitSay(line.text, line.tone);
  }, [expandedFor]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCloseRoadmap = () => {
    setSelectedSlug(null);
    setExpandedFor(null);
    requestAnimationFrame(() => returnFocusRef.current?.focus());
  };

  const handleItemClick = (questionId: string) => {
    navigate(`/questions/${questionId}`);
  };

  const handleToggleStep = (stepId: string) => {
    const step = steps.find((s) => s.id === stepId);
    if (step && !expandedSteps.has(stepId)) {
      const line = stepLine(step);
      bitSay(line.text, line.tone);
    }
    setExpandedSteps(new Set([stepId]));
  };

  const handleProfessionChange = (value: string) => {
    setSelectedProfession(value);
    const count = roadmaps.filter((rm) => !value || rm.profession.toLowerCase() === value.toLowerCase()).length;
    const line = professionLine(value, count);
    bitSay(line.text, line.tone);
  };

  const handleToggleCompletion = async (itemId: string, completed: boolean) => {
    if (!selectedRoadmap) return;

    setPendingItems((prev) => toggleInSet(prev, itemId, true));
    const line = toggleLine(steps, itemId, completed);
    bitSay(line.text, line.tone);
    try {
      // Один вопрос может входить в несколько роадмапов: состояние берётся из общего кэша progress.
      await toggleCompleted.mutateAsync({ id: itemId, on: completed });
    } catch (err) {
      console.error('Ошибка при изменении статуса выполнения:', err);
      setActionError('Не удалось сохранить отметку. Попробуйте ещё раз.');
    } finally {
      setPendingItems((prev) => toggleInSet(prev, itemId, false));
    }
  };

  const renderContent = () => {
    if (loading) {
      return (
        <Grid container spacing={2}>
          {Array.from({ length: 6 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, md: 4 }}>
              <Skeleton variant="rounded" height={168} sx={{ borderRadius: `${radius.lg}px` }} />
            </Grid>
          ))}
        </Grid>
      );
    }

    if (listError) {
      return (
        <EmptyState
          title="Не удалось загрузить роадмапы"
          description={listError}
          action={
            <Button variant="outlined" onClick={handleRetry}>
              Повторить
            </Button>
          }
        />
      );
    }

    if (roadmaps.length === 0) {
      return (
        <EmptyState
          icon={<MapIcon />}
          title="Роадмапов пока нет"
          description="Они появятся здесь, когда будут добавлены. А пока можно готовиться по списку вопросов."
          action={
            <Button variant="outlined" component={RouterLink} to="/questions">
              Перейти к вопросам
            </Button>
          }
        />
      );
    }

    return (
      <>
        {detailError && detailError !== dismissedError && <Alert severity="error" onClose={() => { setActionError(null); setDismissedError(detailError); }} sx={{ mb: 3 }}>{detailError}</Alert>}
        <Box sx={{ display: selectedRoadmap ? 'none' : 'block' }}>
        <RoadmapFilters
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          profession={selectedProfession}
          onProfessionChange={handleProfessionChange}
          professions={professions}
          resultCount={filteredRoadmaps.length}
          onReset={handleClearFilters}
        />

        {filteredRoadmaps.length === 0 ? (
          <EmptyState
            compact
            icon={<SearchOffIcon />}
            title="Роадмапы не найдены"
            description="Попробуйте изменить фильтры или параметры поиска"
            action={
              <Button variant="outlined" onClick={handleClearFilters}>
                Сбросить фильтры
              </Button>
            }
          />
        ) : (
          <Grid container spacing={2}>
            {filteredRoadmaps.map((roadmap) => {
              const detail = details[roadmap.slug];
              return (
                <Grid key={roadmap.id} size={{ xs: 12, sm: 6, md: 4 }}>
                  <RoadmapCard
                    roadmap={roadmap}
                    selected={roadmap.slug === selectedSlug}
                    loading={roadmap.slug === loadingSlug}
                    progress={detail ? getProgress(detail.items) : null}
                    stepsCount={roadmap.steps_count ?? null}
                    onSelect={handleOpenRoadmap}
                  />
                </Grid>
              );
            })}
          </Grid>
        )}

        </Box>
        {selectedRoadmap && (
          <Box ref={detailRef} sx={{ mt: { xs: 4, md: 6 }, scrollMarginTop: `${layout.headerHeight + 16}px` }}>
            <RoadmapDetail
              roadmap={selectedRoadmap}
              steps={steps}
              expandedSteps={expandedSteps}
              pendingItems={pendingItems}
              onToggleStep={handleToggleStep}
              onToggleCompletion={handleToggleCompletion}
              onItemClick={handleItemClick}
              onClose={handleCloseRoadmap}
            />
          </Box>
        )}
      </>
    );
  };

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <PageHeader
        title="Роадмапы"
        description="Выберите роадмап для структурированной подготовки: в каждом подобраны вопросы по темам в порядке изучения."
        actions={
          <Button variant="outlined" component={RouterLink} to="/questions" startIcon={<ArrowBackIcon />}>
            К вопросам
          </Button>
        }
      />
      {renderContent()}
    </Container>
  );
};
