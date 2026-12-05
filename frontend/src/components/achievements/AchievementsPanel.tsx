import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Box, LinearProgress, Skeleton, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { BadgeGrid } from './BadgeTile';
import { BadgeUnlockDialog } from './BadgeUnlockDialog';
import { nextBadges } from './achievements';
import type { Badge } from './achievements';
import { useAchievements, useBadgeCelebration } from './useAchievements';

type Filter = 'all' | 'earned' | 'progress';

const FILTERS: Record<Filter, (b: Badge) => boolean> = {
  all: () => true,
  earned: (b) => b.unlocked,
  progress: (b) => !b.unlocked && b.progress > 0,
};

const EMPTY: Record<Exclude<Filter, 'all'>, string> = {
  earned: 'Пока ни одного значка. Ближайшие — выше: начните с них.',
  progress: 'Нет начатых значков. Оцените пару вопросов — и прогресс появится.',
};

/** Витрина всех значков: общие и по каждому роадмапу. Якорь `#achievements`. */
export const AchievementsPanel = () => {
  const { c } = useTokens();
  const { hash } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const achievements = useAchievements();
  const celebration = useBadgeCelebration(achievements.all, achievements.ready);
  const [filter, setFilter] = useState<Filter>('all');
  const earned = achievements.all.filter((b) => b.unlocked).length;
  const total = achievements.all.length;
  const next = useMemo(() => nextBadges(achievements.all, 3), [achievements.all]);

  useEffect(() => {
    if (hash === '#achievements' && achievements.ready) ref.current?.scrollIntoView({ block: 'start' });
  }, [hash, achievements.ready]);

  const groups = [
    { key: 'general', title: 'Общие', link: null as string | null, badges: achievements.general },
    ...achievements.roadmaps.map((r) => ({
      key: r.detail.slug,
      title: `Роадмап «${r.detail.title}»`,
      link: `/roadmap/${r.detail.slug}`,
      badges: r.badges,
    })),
  ]
    .map((g) => ({ ...g, badges: g.badges.filter(FILTERS[filter]) }))
    .filter((g) => g.badges.length > 0);

  return (
    <Box
      component="section"
      id="achievements"
      ref={ref}
      aria-labelledby="achievements-title"
      sx={{ p: { xs: 2, sm: 3 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface, scrollMarginTop: 80 }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" useFlexGap sx={{ flexWrap: 'wrap', columnGap: 2, rowGap: 1 }}>
        <Stack direction="row" alignItems="baseline" spacing={1.5}>
          <Typography id="achievements-title" variant="h6" component="h2">
            Достижения
          </Typography>
          {total > 0 && (
            <Typography variant="body2" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
              {earned} из {total}
            </Typography>
          )}
        </Stack>
        {achievements.ready && total > 0 && (
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v: Filter | null) => v && setFilter(v)} aria-label="Какие значки показать">
            <ToggleButton value="all" sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
              Все
            </ToggleButton>
            <ToggleButton value="earned" sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
              Получены · {earned}
            </ToggleButton>
            <ToggleButton value="progress" sx={{ px: 1.25, py: 0.25, textTransform: 'none' }}>
              В процессе
            </ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>
      {total > 0 && (
        <LinearProgress
          variant="determinate"
          value={(earned / total) * 100}
          aria-label={`Получено ${earned} из ${total} значков`}
          sx={{ mt: 1.5, height: 6, '& .MuiLinearProgress-bar': { backgroundColor: c.accent } }}
        />
      )}

      {!achievements.ready ? (
        <Stack spacing={1.5} sx={{ mt: 3 }}>
          <Skeleton variant="rounded" height={84} />
          <Skeleton variant="rounded" height={84} />
        </Stack>
      ) : (
        <Stack spacing={3.5} sx={{ mt: 3 }}>
          {filter === 'all' && next.length > 0 && (
            <Box sx={{ p: { xs: 1.5, sm: 2 }, borderRadius: `${radius.lg}px`, bgcolor: c.accentSoft, border: `1px solid ${c.accentBorder}` }}>
              <Typography variant="subtitle2" sx={{ mb: 1.5, color: c.accent }}>
                Ближе всего
              </Typography>
              <BadgeGrid badges={next} showGroup />
            </Box>
          )}
          {groups.map((g) => (
            <Box key={g.key}>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1.5 }}>
                <Typography variant="subtitle2" sx={{ color: c.textMuted }}>
                  {g.title}
                </Typography>
                {g.link && (
                  <Typography
                    component={RouterLink}
                    to={g.link}
                    variant="caption"
                    sx={{ color: c.accent, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                  >
                    Открыть маршрут →
                  </Typography>
                )}
              </Stack>
              <BadgeGrid badges={g.badges} />
            </Box>
          ))}
          {groups.length === 0 && filter !== 'all' && (
            <Typography variant="body2" color="text.secondary">
              {EMPTY[filter]}
            </Typography>
          )}
        </Stack>
      )}
      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Box>
  );
};
