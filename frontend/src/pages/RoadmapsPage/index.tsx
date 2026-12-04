import { useMemo, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Box, Button, Container, Grid, LinearProgress, Skeleton, Stack, Typography } from '@mui/material';
import {
  ArrowForward as ArrowForwardIcon,
  BookOutlined as PassportIcon,
  MapOutlined as MapIcon,
  SearchOff as SearchOffIcon,
} from '@mui/icons-material';
import { useProfessions } from '../../queries/roadmaps';
import { EmptyState, PageHeader } from '../../components/ui';
import { bitSay } from '../../components/ui/bitVoice';
import { BadgeUnlockDialog } from '../../components/achievements/BadgeUnlockDialog';
import { useAchievements, useBadgeCelebration } from '../../components/achievements/useAchievements';
import type { RoadmapWithProgress } from '../../components/achievements/useAchievements';
import { radius, useTokens, wideFrame } from '../../theme/tokens';
import { RoadmapCard } from './RoadmapCard';
import { RoadmapCover } from './RoadmapCover';
import { RoadmapFilters } from './RoadmapFilters';
import { professionLine } from './bitRoadmap';

/** Баннер «Продолжить маршрут»: роадмап, на котором остановились. */
const ContinueBanner = ({ entry }: { entry: RoadmapWithProgress }) => {
  const { c } = useTokens();
  const navigate = useNavigate();
  const current = entry.steps.find((s) => s.status === 'current');
  const index = current ? entry.steps.indexOf(current) : -1;
  const percent = entry.total ? Math.round((entry.done / entry.total) * 100) : 0;
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: '160px minmax(0, 1fr) auto' },
        gap: { xs: 2, sm: 3 },
        alignItems: 'center',
        p: { xs: 2, sm: 2.5 },
        mb: 3,
        border: `1px solid ${c.accentBorder}`,
        borderRadius: `${radius.lg}px`,
        backgroundColor: c.accentSoft,
      }}
    >
      <RoadmapCover slug={entry.detail.slug} title={entry.detail.title} logo={false} sx={{ aspectRatio: '16 / 9', display: { xs: 'none', sm: 'grid' } }} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="caption" sx={{ color: c.accent, fontWeight: 600 }}>
          Продолжить маршрут
        </Typography>
        <Typography variant="h6" component="p" sx={{ overflowWrap: 'anywhere', lineHeight: 1.3 }}>
          {entry.detail.title}
          {current && (
            <Box component="span" sx={{ color: c.textMuted, fontWeight: 500 }}>
              {' '}
              · шаг {index + 1}: {current.title}
            </Box>
          )}
        </Typography>
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 1, maxWidth: 420 }}>
          <LinearProgress
            variant="determinate"
            value={percent}
            aria-label={`Пройдено ${percent}%`}
            sx={{ flex: 1, height: 5, '& .MuiLinearProgress-bar': { backgroundColor: c.success } }}
          />
          <Typography variant="caption" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            {entry.done}/{entry.total}
          </Typography>
        </Stack>
      </Box>
      <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={() => navigate(`/roadmap/${entry.detail.slug}`)}>
        Продолжить
      </Button>
    </Box>
  );
};

export const RoadmapsPage = () => {
  const { c } = useTokens();
  const achievements = useAchievements();
  const celebration = useBadgeCelebration(achievements.celebratable, achievements.ready);
  const professionsQuery = useProfessions();
  const roadmapsQuery = achievements.listQuery;
  const roadmaps = useMemo(() => roadmapsQuery.data ?? [], [roadmapsQuery.data]);
  const professions = professionsQuery.data ?? [];

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProfession, setSelectedProfession] = useState('');

  const bySlug = useMemo(() => new Map(achievements.roadmaps.map((r) => [r.detail.slug, r])), [achievements.roadmaps]);
  // Где остановились: начатый, но не пройденный роадмап с наибольшим прогрессом
  const inProgress = useMemo(
    () =>
      achievements.roadmaps
        .filter((r) => r.done > 0 && r.done < r.total)
        .sort((a, b) => b.done / b.total - a.done / a.total)[0] ?? null,
    [achievements.roadmaps],
  );
  const stamps = achievements.roadmaps.flatMap((r) => r.badges.filter((b) => b.stamp?.kind === 'step'));
  const stamped = stamps.filter((b) => b.unlocked).length;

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

  const handleClearFilters = () => {
    setSearchQuery('');
    setSelectedProfession('');
  };

  const handleProfessionChange = (value: string) => {
    setSelectedProfession(value);
    const count = roadmaps.filter((rm) => !value || rm.profession.toLowerCase() === value.toLowerCase()).length;
    const line = professionLine(value, count);
    bitSay(line.text, line.tone);
  };

  const renderContent = () => {
    if (roadmapsQuery.isPending) {
      return (
        <Grid container spacing={2}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, md: 4 }}>
              <Skeleton variant="rounded" height={360} sx={{ borderRadius: `${radius.lg}px` }} />
            </Grid>
          ))}
        </Grid>
      );
    }

    if (roadmapsQuery.isError) {
      return (
        <EmptyState
          title="Не удалось загрузить роадмапы"
          description="Ошибка при загрузке роадмапов. Пожалуйста, попробуйте позже."
          action={
            <Button variant="outlined" onClick={() => void roadmapsQuery.refetch()}>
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
        {inProgress && <ContinueBanner entry={inProgress} />}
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
              const entry = bySlug.get(roadmap.slug);
              return (
                <Grid key={roadmap.id} size={{ xs: 12, sm: 6, md: 4 }}>
                  <RoadmapCard
                    roadmap={roadmap}
                    done={entry ? entry.done : null}
                    total={entry ? entry.total : null}
                    ranks={entry ? entry.badges.filter((b) => b.stamp?.kind === 'visa') : []}
                  />
                </Grid>
              );
            })}
          </Grid>
        )}
      </>
    );
  };

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <PageHeader
        title="Роадмапы"
        description="Маршруты подготовки: шаги в порядке изучения, собеседование с Битом на каждом шаге, штампы в паспорт за шаги и визы за ранги."
        actions={
          stamps.length > 0 && (
            <Button
              variant="outlined"
              component={RouterLink}
              to="/profile#achievements"
              startIcon={<PassportIcon sx={{ color: c.accent }} />}
            >
              Паспорт: {stamped} из {stamps.length} штампов
            </Button>
          )
        }
      />
      {renderContent()}
      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Container>
  );
};
