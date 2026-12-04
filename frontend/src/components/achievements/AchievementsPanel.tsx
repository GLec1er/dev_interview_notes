import { useEffect, useRef } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Box, LinearProgress, Skeleton, Stack, Typography } from '@mui/material';
import { radius, useTokens } from '../../theme/tokens';
import { BadgeGrid } from './BadgeTile';
import { BadgeUnlockDialog } from './BadgeUnlockDialog';
import { OfferCollection } from './OfferCollection';
import { PassportBook } from './PassportBook';
import { useAchievements, useBadgeCelebration } from './useAchievements';

/** Витрина всех значков: общие и по каждому роадмапу. Якорь `#achievements`. */
export const AchievementsPanel = () => {
  const { c } = useTokens();
  const { hash } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const achievements = useAchievements();
  const celebration = useBadgeCelebration(achievements.celebratable, achievements.ready);
  const earned = achievements.all.filter((b) => b.unlocked).length;
  const total = achievements.all.length;

  useEffect(() => {
    if (hash === '#achievements' && achievements.ready) ref.current?.scrollIntoView({ block: 'start' });
  }, [hash, achievements.ready]);

  return (
    <Box
      component="section"
      id="achievements"
      ref={ref}
      aria-labelledby="achievements-title"
      sx={{ p: { xs: 2, sm: 3 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface, scrollMarginTop: 80 }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="baseline" spacing={2}>
        <Typography id="achievements-title" variant="h6" component="h2">
          Достижения
        </Typography>
        {total > 0 && (
          <Typography variant="body2" sx={{ color: c.textMuted, fontVariantNumeric: 'tabular-nums' }}>
            {earned} из {total}
          </Typography>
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
          {achievements.offers.length > 0 && (
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1.5 }}>
                <Typography variant="subtitle2" sx={{ color: c.textMuted }}>
                  Офферы · {achievements.offers.filter((o) => o.unlocked).length} из {achievements.offers.length}
                </Typography>
                <Typography
                  component={RouterLink}
                  to="/companies"
                  variant="caption"
                  sx={{ color: c.accent, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                >
                  К компаниям →
                </Typography>
              </Stack>
              <OfferCollection offers={achievements.offers} nearest={3} />
              {achievements.company.length > 0 && (
                <Box sx={{ mt: 2 }}>
                  <BadgeGrid badges={achievements.company} />
                </Box>
              )}
            </Box>
          )}
          {achievements.general.length > 0 && (
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1.5, color: c.textMuted }}>
                Общие
              </Typography>
              <BadgeGrid badges={achievements.general} />
            </Box>
          )}
          {achievements.roadmaps.map((r) => (
            <Box key={r.detail.slug}>
              <Stack direction="row" justifyContent="space-between" alignItems="baseline" sx={{ mb: 1.5 }}>
                <Typography variant="subtitle2" sx={{ color: c.textMuted }}>
                  Паспорт · {r.detail.title}
                </Typography>
                <Typography
                  component={RouterLink}
                  to={`/roadmap/${r.detail.slug}`}
                  variant="caption"
                  sx={{ color: c.accent, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                >
                  Открыть маршрут →
                </Typography>
              </Stack>
              <PassportBook slug={r.detail.slug} title={r.detail.title} badges={r.badges} dense />
            </Box>
          ))}
        </Stack>
      )}
      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Box>
  );
};
