import { useRef } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { Box, Button, CircularProgress, Container, Stack, Tab, Tabs } from '@mui/material';
import { EmojiEventsOutlined, InsightsOutlined, PersonOutline, TimelineRounded } from '@mui/icons-material';
import type { ReactElement, ReactNode } from 'react';
import { useAuth } from '../../context/auth-context';
import { useCompletionStats } from '../../queries/progress';
import { useCompletionStatsByCategory } from '../../queries/profile';
import { EmptyState, PageHeader } from '../../components/ui';
import { layout, useTokens, wideFrame } from '../../theme/tokens';
import { useAchievements, useBadgeCelebration } from '../../components/achievements/useAchievements';
import { BadgeUnlockDialog } from '../../components/achievements/BadgeUnlockDialog';
import { ProfileHero } from './ProfileHero';
import { ProgressCard } from './ProgressCard';
import { ActivityCard } from './ActivityCard';
import { AccountTab } from './AccountTab';
import { PROFILE_TABS, TAB_LABELS, tabFromLocation, tabHref } from './tabs';
import type { ProfileTab } from './tabs';
import { CategoryProgress } from './CategoryProgress';
import { GoalCard } from './GoalCard';
import { AchievementsPanel } from '../../components/achievements/AchievementsPanel';

const TAB_ICONS: Record<ProfileTab, ReactElement> = {
  activity: <TimelineRounded />,
  progress: <InsightsOutlined />,
  achievements: <EmojiEventsOutlined />,
  account: <PersonOutline />,
};

/** Счётчик на вкладке: «12» на повтор, «3 / 23» значков. */
const TabCount = ({ children, accent }: { children: ReactNode; accent?: boolean }) => {
  const { c } = useTokens();
  return (
    <Box
      component="span"
      sx={{
        ml: 0.75,
        px: 0.75,
        py: '1px',
        borderRadius: 10,
        fontSize: 11,
        fontWeight: 600,
        lineHeight: 1.5,
        fontVariantNumeric: 'tabular-nums',
        bgcolor: accent ? c.accentSoft : c.surface2,
        color: accent ? c.accent : c.textMuted,
      }}
    >
      {children}
    </Box>
  );
};

export const UserProfilePage = () => {
  const { c } = useTokens();
  const { user, isLoading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const tabsAnchor = useRef<HTMLDivElement>(null);
  const tab = tabFromLocation(location.search, location.hash);
  const statsQuery = useCompletionStats();
  const categoriesQuery = useCompletionStatsByCategory();
  const stats = statsQuery.data ?? null;
  const status = statsQuery.isError ? 'error' : statsQuery.isPending ? 'loading' : 'ready';
  const categories = categoriesQuery.data ?? [];
  const achievements = useAchievements();
  // Поздравление с новыми значками — на уровне страницы, чтобы срабатывало на любой вкладке
  const celebration = useBadgeCelebration(achievements.all, achievements.ready);
  const earned = achievements.all.filter((b) => b.unlocked).length;
  const due = stats?.due_count ?? 0;

  const changeTab = (next: ProfileTab) => {
    navigate(tabHref(next), { replace: true });
    // Если панель вкладок уже прилипла к шапке, поднимаемся к началу содержимого вкладки
    const anchor = tabsAnchor.current;
    if (anchor && anchor.getBoundingClientRect().top < layout.headerHeight) {
      window.scrollTo({ top: anchor.getBoundingClientRect().top + window.scrollY - layout.headerHeight, behavior: 'auto' });
    }
  };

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
      <ProfileHero user={user} stats={stats} badges={achievements.all} badgesReady={achievements.ready} />

      <Box ref={tabsAnchor} />
      <Box
        sx={{
          position: 'sticky',
          top: layout.headerHeight,
          zIndex: 5,
          mt: 3,
          mb: 3,
          bgcolor: c.bg,
          borderBottom: `1px solid ${c.border}`,
        }}
      >
        <Tabs
          value={tab}
          onChange={(_, value: ProfileTab) => changeTab(value)}
          variant="scrollable"
          scrollButtons={false}
          aria-label="Разделы профиля"
          sx={{ minHeight: 48, '& .MuiTab-root': { minHeight: 48, minWidth: 0, textTransform: 'none', fontWeight: 600, px: { xs: 1.25, sm: 2 } } }}
        >
          {PROFILE_TABS.map((t) => (
            <Tab
              key={t}
              value={t}
              id={`profile-tab-${t}`}
              aria-controls={`profile-panel-${t}`}
              icon={TAB_ICONS[t]}
              iconPosition="start"
              label={
                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
                  {TAB_LABELS[t]}
                  {t === 'progress' && due > 0 && <TabCount accent>{due}</TabCount>}
                  {t === 'achievements' && achievements.ready && achievements.all.length > 0 && (
                    <TabCount accent={earned > 0}>
                      {earned} / {achievements.all.length}
                    </TabCount>
                  )}
                </Box>
              }
              // На телефоне без иконок: четыре подписи помещаются в ширину экрана
              sx={{ '& .MuiTab-iconWrapper': { fontSize: 18, mr: 0.75, display: { xs: 'none', sm: 'inline-flex' } } }}
            />
          ))}
        </Tabs>
      </Box>

      <Box role="tabpanel" id={`profile-panel-${tab}`} aria-labelledby={`profile-tab-${tab}`}>
        {tab === 'activity' && (
          <Box sx={twoCols(8)}>
            <ActivityCard />
            <GoalCard />
          </Box>
        )}
        {tab === 'progress' && (
          <Box sx={twoCols(4)}>
            <ProgressCard stats={stats} status={status} />
            {categories.length > 0 && <CategoryProgress items={categories} />}
          </Box>
        )}
        {tab === 'achievements' && <AchievementsPanel />}
        {tab === 'account' && <AccountTab user={user} />}
      </Box>
      <BadgeUnlockDialog badges={celebration.fresh} onClose={celebration.dismiss} />
    </Container>
  );
};
