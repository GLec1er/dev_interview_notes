import { Link as RouterLink } from 'react-router-dom';
import { Box, Button, CircularProgress, Container, Stack } from '@mui/material';
import { PersonOutline } from '@mui/icons-material';
import { useAuth } from '../../context/auth-context';
import { useCompletionStats } from '../../queries/progress';
import { useCompletionStatsByCategory } from '../../queries/profile';
import { EmptyState, PageHeader } from '../../components/ui';
import { wideFrame } from '../../theme/tokens';
import { useAchievements } from '../../components/achievements/useAchievements';
import { ProfileHero } from './ProfileHero';
import { ProgressCard } from './ProgressCard';
import { ActivityCard } from './ActivityCard';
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
  const achievements = useAchievements();

  if (authLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 12 }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  if (!user) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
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

  const twoCols = (main: number) => ({
    display: 'grid',
    gap: 3,
    alignItems: 'start',
    gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: `minmax(0, ${main}fr) minmax(0, ${12 - main}fr)` },
  });

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: { xs: 6, md: 10 } }}>
      <PageHeader title="Профиль" description="Ваш прогресс подготовки, активность и достижения." />
      <Stack spacing={3}>
        <ProfileHero user={user} stats={stats} badges={achievements.all} badgesReady={achievements.ready} />
        <Box sx={twoCols(8)}>
          <ActivityCard />
          <GoalCard />
        </Box>
        <Box sx={twoCols(4)}>
          <ProgressCard stats={stats} status={status} />
          {categories.length > 0 && <CategoryProgress items={categories} />}
        </Box>
        <AchievementsPanel />
        <ProfileSettings user={user} />
      </Stack>
    </Container>
  );
};
