import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, Container, Skeleton, Stack, Typography, useMediaQuery, useTheme } from '@mui/material';
import { ArrowBack as ArrowBackIcon, QuizOutlined as QuizIcon } from '@mui/icons-material';
import { EmptyState } from '../../components/ui';
import { bitSay } from '../../components/ui/bitVoice';
import { useProgress, useToggleCompleted } from '../../queries/progress';
import { layout, radius, useTokens, wideFrame } from '../../theme/tokens';
import { PassportBook } from '../../components/achievements/PassportBook';
import { BadgeUnlockDialog } from '../../components/achievements/BadgeUnlockDialog';
import { useAchievements, useBadgeCelebration } from '../../components/achievements/useAchievements';
import { RoadmapHero } from './RoadmapHero';
import { RoadmapPath } from './RoadmapPath';
import { StepPanel } from './StepPanel';
import { openLine, stepLine, toggleLine } from './bitRoadmap';

const toggleInSet = (set: Set<string>, value: string, include: boolean): Set<string> => {
  const next = new Set(set);
  if (include) next.add(value);
  else next.delete(value);
  return next;
};

/** Страница роадмапа `/roadmap/:slug`: карта маршрута, открытый шаг и значки. */
export const RoadmapPage = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { c } = useTokens();
  const theme = useTheme();
  const stacked = useMediaQuery(theme.breakpoints.down('lg'));
  const panelRef = useRef<HTMLDivElement>(null);
  const achievements = useAchievements();
  const progress = useProgress();
  const toggleCompleted = useToggleCompleted();
  const celebration = useBadgeCelebration(achievements.celebratable, achievements.ready);

  const entry = achievements.roadmaps.find((r) => r.detail.slug === slug) ?? null;
  const listed = achievements.listQuery.data?.some((r) => r.slug === slug);
  const detailQuery = achievements.detailQueries[achievements.listQuery.data?.findIndex((r) => r.slug === slug) ?? -1];
  const loading = achievements.listQuery.isPending || Boolean(detailQuery?.isPending) || !achievements.progressReady;
  const notFound = !achievements.listQuery.isPending && !listed;

  const steps = useMemo(() => entry?.steps ?? [], [entry]);
  const currentStep = steps.find((s) => s.status === 'current') ?? null;
  const [selected, setSelected] = useState<{ slug: string; stepId: string } | null>(null);
  const selectedId = (selected?.slug === slug ? selected.stepId : null) ?? currentStep?.id ?? steps[0]?.id ?? null;
  const selectedIndex = steps.findIndex((s) => s.id === selectedId);
  const selectedStep = selectedIndex >= 0 ? steps[selectedIndex] : null;
  const [pendingItems, setPendingItems] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  // Открыли роадмап (детали и прогресс готовы) — Бит рассказывает, где мы на маршруте
  const ready = Boolean(entry) && achievements.progressReady;
  useEffect(() => {
    if (!ready || !entry) return;
    const line = openLine(entry.detail.title, entry.steps);
    bitSay(line.text, line.tone);
  }, [ready, slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectStep = (stepId: string) => {
    const step = steps.find((s) => s.id === stepId);
    if (step && stepId !== selectedId) {
      const line = stepLine(step);
      bitSay(line.text, line.tone);
    }
    setSelected({ slug, stepId });
    // В одну колонку панель шага стоит над картой: показываем её после выбора шага
    if (stacked) {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }));
    }
  };

  const handleToggle = async (itemId: string, completed: boolean) => {
    setPendingItems((prev) => toggleInSet(prev, itemId, true));
    const line = toggleLine(steps, itemId, completed);
    bitSay(line.text, line.tone);
    try {
      await toggleCompleted.mutateAsync({ id: itemId, on: completed });
    } catch {
      setActionError('Не удалось сохранить отметку. Попробуйте ещё раз.');
    } finally {
      setPendingItems((prev) => toggleInSet(prev, itemId, false));
    }
  };

  const startInterview = (stepId: string) => navigate(`/roadmap/${slug}/step/${stepId}/interview/setup`);
  const openQuestion = (questionId: string) => navigate(`/questions/${questionId}`);

  const back = (
    <Button component={RouterLink} to="/roadmap" variant="text" startIcon={<ArrowBackIcon />} sx={{ ml: -1, mb: 1.5, color: c.textMuted }}>
      Все роадмапы
    </Button>
  );

  if (notFound || (detailQuery?.isError && !entry)) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pt: { xs: 3, md: 5 }, pb: 10 }}>
        {back}
        <EmptyState
          icon={<QuizIcon />}
          title={notFound ? 'Роадмап не найден' : 'Не удалось загрузить роадмап'}
          description={notFound ? 'Возможно, он переименован или снят с публикации.' : 'Попробуйте обновить страницу чуть позже.'}
          action={
            <Button variant="outlined" component={RouterLink} to="/roadmap">
              К списку роадмапов
            </Button>
          }
        />
      </Container>
    );
  }

  if (loading || !entry) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pt: { xs: 3, md: 5 }, pb: 10 }}>
        {back}
        <Skeleton variant="rounded" height={280} sx={{ borderRadius: `${radius.xl}px` }} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1fr 440px' }, gap: 3, mt: 3 }}>
          <Skeleton variant="rounded" height={520} sx={{ borderRadius: `${radius.lg}px` }} />
          <Skeleton variant="rounded" height={360} sx={{ borderRadius: `${radius.lg}px` }} />
        </Box>
      </Container>
    );
  }

  const blockedBy = selectedStep?.status === 'future' ? currentStep : null;
  const finish = entry.badges.find((b) => b.tier === 'gold') ?? null;
  const stamps = entry.badges.filter((b) => b.stamp?.kind === 'step');
  const visas = entry.badges.filter((b) => b.stamp?.kind === 'visa');
  const openFromPassport = (stepId: string) => {
    selectStep(stepId);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' }));
  };

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pt: { xs: 2, md: 3 }, pb: { xs: 6, md: 10 } }}>
      {back}
      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}

      <RoadmapHero
        roadmap={entry.detail}
        steps={steps}
        badges={entry.badges}
        onInterview={startInterview}
        onOpenQuestion={openQuestion}
      />

      {steps.length === 0 ? (
        <Box sx={{ mt: 3 }}>
          <EmptyState compact icon={<QuizIcon />} title="В этом роадмапе пока нет вопросов" />
        </Box>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(380px, 460px)' },
            gap: { xs: 3, lg: 4 },
            mt: { xs: 3, md: 4 },
            alignItems: 'start',
          }}
        >
          <Box
            sx={{
              minWidth: 0,
              p: { xs: 1.5, sm: 3 },
              border: `1px solid ${c.border}`,
              borderRadius: `${radius.lg}px`,
              backgroundColor: c.surface,
              backgroundImage: `radial-gradient(${c.gridLine} 1px, transparent 1px)`,
              backgroundSize: '22px 22px',
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1, px: 1 }}>
              <Typography variant="h6" component="h2">
                Маршрут
              </Typography>
              <Typography variant="caption" sx={{ color: c.textMuted }}>
                Нажмите на шаг, чтобы открыть его
              </Typography>
            </Stack>
            <RoadmapPath steps={steps} selectedId={selectedId} onSelect={selectStep} finish={finish} />
          </Box>

          {selectedStep && (
            <Box
              ref={panelRef}
              sx={{
                position: { lg: 'sticky' },
                top: { lg: layout.headerHeight + 16 },
                minWidth: 0,
                order: { xs: -1, lg: 0 },
                scrollMarginTop: `${layout.headerHeight + 12}px`,
              }}
            >
              <StepPanel
                key={selectedStep.id}
                step={selectedStep}
                index={selectedIndex}
                stepsCount={steps.length}
                blockedBy={blockedBy}
                levelOf={progress.levelOf}
                pendingItems={pendingItems}
                onToggleCompletion={handleToggle}
                onOpenQuestion={openQuestion}
                onInterview={startInterview}
                onNext={selectedIndex + 1 < steps.length ? () => selectStep(steps[selectedIndex + 1].id) : null}
              />
            </Box>
          )}
        </Box>
      )}

      <Box component="section" aria-labelledby="roadmap-passport" sx={{ mt: { xs: 4, md: 6 } }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'baseline' }} spacing={0.5} sx={{ mb: 2 }}>
          <Typography id="roadmap-passport" variant="h5" component="h2">
            Паспорт маршрута
          </Typography>
          <Typography variant="body2" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            Штампов {stamps.filter((b) => b.unlocked).length} из {stamps.length} · виз {visas.filter((b) => b.unlocked).length} из {visas.length}
          </Typography>
        </Stack>
        <PassportBook slug={entry.detail.slug} title={entry.detail.title} badges={entry.badges} onSelectStep={openFromPassport} />
      </Box>

      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Container>
  );
};
