import { Link as RouterLink, Navigate, useLocation, useRoutes } from 'react-router-dom';
import { Box, Button, Container, Skeleton, Tab, Tabs, Typography } from '@mui/material';
import { WorkOutline } from '@mui/icons-material';
import { hasFeature, useAccess } from '../../queries/access';
import { useMatchProfile } from '../../queries/jobs';
import { EmptyState, PageHeader } from '../../components/ui';
import { wideFrame } from '../../theme/tokens';
import { NotFoundPage } from '../NotFoundPage';
import { FeedTab } from './FeedTab';
import { JobDetailPage } from './JobDetailPage';
import { Onboarding } from './Onboarding';
import { QueueTab } from './QueueTab';
import { ResumesTab } from './ResumesTab';
import { TrackerTab } from './TrackerTab';

/** Вкладки по шагам поиска работы: нашли → откликаемся → следим за этапами. */
const TABS = [
  {
    to: '/jobs',
    label: 'Вакансии',
    short: 'найденное под вас',
    hint: 'Вакансии с карьерных сайтов компаний. Сверху — те, что лучше всего подходят вашему резюме и ответам.',
  },
  {
    to: '/jobs/queue',
    label: 'Очередь',
    short: 'до 10 на сегодня',
    hint: 'До 10 вакансий на сегодня, на которые вы откликнетесь. Отклик — на сайте работодателя, потом «Я отправил».',
  },
  {
    to: '/jobs/tracker',
    label: 'Трекер',
    short: 'ваши отклики и этапы',
    hint: 'Куда вы уже откликнулись и на каком вы этапе: скрининг, собеседование, оффер.',
  },
  {
    to: '/jobs/resume',
    label: 'Резюме',
    short: 'основа подбора',
    hint: 'Версии резюме. По основной считается совпадение с вакансиями.',
  },
];

/** Новичок сначала проходит знакомство: резюме и три вопроса. */
const FeedGate = () => {
  const profile = useMatchProfile();
  if (profile.isPending) return <Skeleton variant="rounded" height={240} />;
  if (profile.data && !profile.data.onboarded) return <Navigate to="/jobs/setup" replace />;
  return <FeedTab />;
};

/** Раздел «Вакансии»: доступ по фиче jobs.feed, вкладки — вложенные маршруты внутри чанка раздела. */
export const JobsLayout = () => {
  const access = useAccess();
  const { pathname } = useLocation();
  const page = useRoutes([
    { index: true, element: <FeedGate /> },
    { path: 'setup', element: <Onboarding /> },
    { path: 'queue', element: <QueueTab /> },
    { path: 'tracker', element: <TrackerTab /> },
    { path: 'resume', element: <ResumesTab /> },
    { path: 'postings/:postingId', element: <JobDetailPage /> },
    { path: '*', element: <NotFoundPage /> },
  ]);

  if (access.isPending) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
        <Skeleton variant="rounded" height={200} sx={{ mt: 6 }} />
      </Container>
    );
  }
  const data = access.data;
  if (!data) return <NotFoundPage />;

  if (!hasFeature(data, 'jobs.feed')) {
    if (!data.can_purchase) return <NotFoundPage />;
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
        <PageHeader title="Вакансии" />
        <EmptyState
          icon={<WorkOutline />}
          title="Раздел доступен по подписке"
          description="Подбор вакансий под ваш профиль, очередь откликов и трекер собеседований."
          action={
            <Button component={RouterLink} to="/billing" variant="contained">
              Выбрать тариф
            </Button>
          }
        />
      </Container>
    );
  }

  const current = TABS.findIndex((t) => t.to !== '/jobs' && pathname.startsWith(t.to));
  const tab = current === -1 ? (pathname.startsWith('/jobs/postings') ? false : 0) : current;
  const setup = pathname.startsWith('/jobs/setup');
  const hint = tab === false ? null : TABS[tab].hint;

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
      <PageHeader
        title="Вакансии"
        description="Подбираем вакансии Python-разработчика под ваше резюме, помогаем откликнуться и следить за собеседованиями."
      />
      {!setup && (
        <Box sx={{ mb: 3 }}>
          <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <Tabs value={tab} variant="scrollable" allowScrollButtonsMobile aria-label="Разделы вакансий">
              {TABS.map((t) => (
                <Tab
                  key={t.to}
                  component={RouterLink}
                  to={t.to}
                  sx={{ alignItems: 'flex-start', textAlign: 'left', py: 1.25 }}
                  label={
                    <Box component="span" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                      <span>{t.label}</span>
                      <Typography component="span" variant="caption" color="text.secondary" sx={{ textTransform: 'none', display: { xs: 'none', sm: 'block' } }}>
                        {t.short}
                      </Typography>
                    </Box>
                  }
                />
              ))}
            </Tabs>
          </Box>
          {hint && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              {hint}
            </Typography>
          )}
        </Box>
      )}
      {page}
    </Container>
  );
};
