import { Link as RouterLink, useLocation, useRoutes } from 'react-router-dom';
import { Box, Button, Container, Skeleton, Tab, Tabs } from '@mui/material';
import { WorkOutline } from '@mui/icons-material';
import { hasFeature, useAccess } from '../../queries/access';
import { EmptyState, PageHeader } from '../../components/ui';
import { wideFrame } from '../../theme/tokens';
import { NotFoundPage } from '../NotFoundPage';
import { FeedTab } from './FeedTab';
import { JobDetailPage } from './JobDetailPage';
import { QueueTab } from './QueueTab';
import { ResumesTab } from './ResumesTab';
import { TrackerTab } from './TrackerTab';

const TABS = [
  { to: '/jobs', label: 'Вакансии' },
  { to: '/jobs/queue', label: 'Очередь' },
  { to: '/jobs/tracker', label: 'Трекер' },
  { to: '/jobs/resume', label: 'Резюме' },
];

/** Раздел «Вакансии»: доступ по фиче jobs.feed, вкладки — вложенные маршруты внутри чанка раздела. */
export const JobsLayout = () => {
  const access = useAccess();
  const { pathname } = useLocation();
  const page = useRoutes([
    { index: true, element: <FeedTab /> },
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

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
      <PageHeader
        title="Вакансии"
        description="Вакансии собираются на сервере из карьерных сайтов компаний. Отклик — на сайте работодателя, трекер ведётся здесь."
      />
      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tab} variant="scrollable" allowScrollButtonsMobile aria-label="Разделы вакансий">
          {TABS.map((t) => (
            <Tab key={t.to} label={t.label} component={RouterLink} to={t.to} />
          ))}
        </Tabs>
      </Box>
      {page}
    </Container>
  );
};
