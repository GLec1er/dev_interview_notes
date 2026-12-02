import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, CircularProgress, Container, Grid, Stack } from '@mui/material';
import { PersonOutline } from '@mui/icons-material';
import { useAuth } from '../../context/auth-context';
import { questionCompletionService } from '../../services/questionCompletionService';
import { EmptyState, PageHeader } from '../../components/ui';
import { layout } from '../../theme/tokens';
import { ProfileSummary } from './ProfileSummary';
import { ProfileSettings } from './ProfileSettings';
import { CategoryProgress } from './CategoryProgress';
import type { CategoryStat, CompletionStats } from './common';

interface StatsState {
  status: 'loading' | 'ready' | 'error';
  stats: CompletionStats | null;
  categories: CategoryStat[];
}

export const UserProfilePage = () => {
  const { user, isLoading: authLoading } = useAuth();
  const userId = user?.id;
  const [statsState, setStatsState] = useState<StatsState>({ status: 'loading', stats: null, categories: [] });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    (async () => {
      const [statsRes, categoriesRes] = await Promise.allSettled([
        questionCompletionService.getCompletionStats(),
        questionCompletionService.getCompletionStatsByCategory(),
      ]);
      if (cancelled) return;

      if (statsRes.status === 'rejected') console.error('Failed to load completion stats:', statsRes.reason);
      if (categoriesRes.status === 'rejected') {
        console.error('Failed to load completion stats by category:', categoriesRes.reason);
      }

      setStatsState({
        status: statsRes.status === 'fulfilled' ? 'ready' : 'error',
        stats: statsRes.status === 'fulfilled' ? statsRes.value : null,
        categories: categoriesRes.status === 'fulfilled' ? (categoriesRes.value.items ?? []) : [],
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (authLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  if (!user) {
    return (
      <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
        <PageHeader title="Профиль" />
        <EmptyState
          icon={<PersonOutline />}
          title="Пользователь не найден"
          description="Пожалуйста, авторизуйтесь, чтобы открыть профиль."
          action={
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} justifyContent="center">
              <Button component={RouterLink} to="/login" variant="contained">
                Войти
              </Button>
              <Button component={RouterLink} to="/" variant="outlined">
                На главную
              </Button>
            </Stack>
          }
        />
      </Container>
    );
  }

  return (
    <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 10 } }}>
      <PageHeader title="Профиль" description="Личные данные и прогресс подготовки." />
      <Grid container spacing={3} alignItems="flex-start">
        <Grid size={{ xs: 12, md: 4 }} sx={{ position: { md: 'sticky' }, top: { md: layout.headerHeight + 24 } }}>
          <ProfileSummary user={user} stats={statsState.stats} status={statsState.status} />
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={3}>
            <ProfileSettings user={user} />
            {statsState.categories.length > 0 && <CategoryProgress items={statsState.categories} />}
          </Stack>
        </Grid>
      </Grid>
    </Container>
  );
};
