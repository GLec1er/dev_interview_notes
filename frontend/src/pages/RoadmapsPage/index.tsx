import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Container, Grid, Skeleton } from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  MapOutlined as MapIcon,
  SearchOff as SearchOffIcon,
} from '@mui/icons-material';
import { roadmapService, type RoadmapDetail as RoadmapDetailData, type RoadmapListResponse } from '../../services/roadmapService';
import { questionCompletionService } from '../../services/questionCompletionService';
import { EmptyState, PageHeader } from '../../components/ui';
import { layout, radius, wideFrame } from '../../theme/tokens';
import { RoadmapCard } from './RoadmapCard';
import { RoadmapDetail } from './RoadmapDetail';
import { RoadmapFilters } from './RoadmapFilters';
import { buildSteps, getProgress } from './roadmapUtils';

const toggleInSet = (set: Set<string>, value: string, include: boolean): Set<string> => {
  const next = new Set(set);
  if (include) next.add(value);
  else next.delete(value);
  return next;
};

export const RoadmapsPage = () => {
  const navigate = useNavigate();
  const detailRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const [roadmaps, setRoadmaps] = useState<RoadmapListResponse[]>([]);
  const [professions, setProfessions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProfession, setSelectedProfession] = useState('');

  // Детали кешируются по slug, чтобы карточки уже открытых роадмапов показывали прогресс.
  const [details, setDetails] = useState<Record<string, RoadmapDetailData>>({});
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Set<string>>(new Set());
  const [pendingItems, setPendingItems] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const [roadmapsData, professionsData] = await Promise.all([
          roadmapService.getAllRoadmaps(),
          roadmapService.getProfessions(),
        ]);
        if (cancelled) return;
        const enriched = await Promise.all(roadmapsData.map(async (roadmap) => {
          if (roadmap.steps_count != null && roadmap.questions_count != null) return roadmap;
          try {
            const detail = await roadmapService.getRoadmapDetailBySlug(roadmap.slug);
            return { ...roadmap, steps_count: roadmap.steps_count ?? detail.steps?.length, questions_count: roadmap.questions_count ?? detail.items.length };
          } catch { return roadmap; }
        }));
        if (cancelled) return;
        setRoadmaps(enriched);
        setProfessions(professionsData || []);
        setListError(null);
      } catch (err) {
        if (cancelled) return;
        console.error('Ошибка при загрузке данных:', err);
        setListError('Ошибка при загрузке роадмапов. Пожалуйста, попробуйте позже.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!selectedSlug) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    detailRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    detailRef.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [selectedSlug]);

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
  const steps = useMemo(() => (selectedRoadmap ? buildSteps(selectedRoadmap.items, selectedRoadmap.steps) : []), [selectedRoadmap]);

  const handleRetry = () => {
    setLoading(true);
    setListError(null);
    setReloadKey((key) => key + 1);
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedProfession('');
  };

  const handleOpenRoadmap = async (slug: string, opener: HTMLElement) => {
    if (loadingSlug) return;
    returnFocusRef.current = opener;
    try {
      setLoadingSlug(slug);
      setDetailError(null);
      const roadmap = await roadmapService.getRoadmapDetailBySlug(slug);

      const itemsWithCompletion = await Promise.all(
        roadmap.items.map(async (item) => {
          const completion = await questionCompletionService.isQuestionCompleted(item.id);
          return { ...item, is_completed: completion.is_completed };
        }),
      );

      const detail = { ...roadmap, items: itemsWithCompletion };
      setDetails((prev) => ({ ...prev, [slug]: detail }));
      if (slug !== selectedSlug) {
        const availableSteps = buildSteps(detail.items, detail.steps);
        const current = availableSteps.find((step) => step.status === 'current') ?? availableSteps[0];
        setExpandedSteps(new Set(current ? [current.id] : []));
      }
      setSelectedSlug(slug);
    } catch (err) {
      console.error('Ошибка при загрузке роадмапа:', err);
      setDetailError('Не удалось загрузить роадмап. Пожалуйста, попробуйте позже.');
    } finally {
      setLoadingSlug(null);
    }
  };

  const handleCloseRoadmap = () => {
    setSelectedSlug(null);
    requestAnimationFrame(() => returnFocusRef.current?.focus());
  };

  const handleItemClick = (questionId: string) => {
    navigate(`/questions/${questionId}`);
  };

  const handleToggleStep = (stepId: string) => {
    setExpandedSteps(new Set([stepId]));
  };

  const handleToggleCompletion = async (itemId: string, completed: boolean) => {
    if (!selectedRoadmap) return;

    setPendingItems((prev) => toggleInSet(prev, itemId, true));
    try {
      if (completed) {
        await questionCompletionService.markQuestionComplete(itemId);
      } else {
        await questionCompletionService.unmarkQuestionComplete(itemId);
      }

      // Один вопрос может входить в несколько роадмапов — обновляем все закешированные.
      setDetails((prev) => {
        const next: Record<string, RoadmapDetailData> = {};
        for (const [slug, detail] of Object.entries(prev)) {
          next[slug] = detail.items.some((item) => item.id === itemId)
            ? {
                ...detail,
                items: detail.items.map((item) => (item.id === itemId ? { ...item, is_completed: completed } : item)),
              }
            : detail;
        }
        return next;
      });
    } catch (err) {
      console.error('Ошибка при изменении статуса выполнения:', err);
      setDetailError('Не удалось сохранить отметку. Попробуйте ещё раз.');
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
        {detailError && <Alert severity="error" onClose={() => setDetailError(null)} sx={{ mb: 3 }}>{detailError}</Alert>}
        <Box sx={{ display: selectedRoadmap ? 'none' : 'block' }}>
        <RoadmapFilters
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          profession={selectedProfession}
          onProfessionChange={setSelectedProfession}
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
