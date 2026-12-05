import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, CircularProgress, Container, Grid, Stack } from '@mui/material';
import { PersonOutline } from '@mui/icons-material';
import { useAuth } from '../../context/auth-context';
import { useCompletionStats } from '../../queries/progress';
import { useCompletionStatsByCategory } from '../../queries/profile';
import { EmptyState, PageHeader } from '../../components/ui';
import { layout } from '../../theme/tokens';
import { ProfileSummary } from './ProfileSummary';
import { ProfileSettings } from './ProfileSettings';
import { CategoryProgress } from './CategoryProgress';
import { GoalCard } from './GoalCard';
import { AchievementsPanel } from '../../components/achievements/AchievementsPanel';

export const UserProfilePage = () => {
  const { user, isLoading: authLoading } = useAuth();
  const statsQuery = useCompletionStats();
  const categoriesQuery = useCompletionStatsByCategory();
  const stats = statsQuery.data ?? null;
  const status = statsQuery.isError ? 'error' : statsQuery.isPending ? 'loading' : 'ready';
  const categories = categoriesQuery.data ?? [];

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
          <ProfileSummary user={user} stats={stats} status={status} />
        </Grid>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack spacing={3}>
            <GoalCard />
            <AchievementsPanel />
            <ProfileSettings user={user} />
            {categories.length > 0 && <CategoryProgress items={categories} />}
          </Stack>
        </Grid>
      </Grid>
    </Container>
  );
};
