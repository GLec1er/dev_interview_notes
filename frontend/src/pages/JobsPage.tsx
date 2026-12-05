import { Link as RouterLink } from 'react-router-dom';
import { Button, Container, Skeleton } from '@mui/material';
import { WorkOutline } from '@mui/icons-material';
import { hasFeature, useAccess } from '../queries/access';
import { EmptyState, PageHeader } from '../components/ui';
import { wideFrame } from '../theme/tokens';
import { NotFoundPage } from './NotFoundPage';

/** Раздел «Вакансии»: этап 0 — только проверка доступа, сам раздел появится на этапе 1. */
export const JobsPage = () => {
  const access = useAccess();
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
          description="Подбор вакансий под ваш профиль, очередь откликов с готовыми черновиками и трекер собеседований."
          action={
            <Button component={RouterLink} to="/billing" variant="contained">
              Выбрать тариф
            </Button>
          }
        />
      </Container>
    );
  }

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
      <PageHeader title="Вакансии" description="Подбор вакансий, очередь откликов и трекер." />
      <EmptyState
        icon={<WorkOutline />}
        title="Раздел в разработке"
        description="Доступ уже работает. Следующий этап — импорт вакансий из VacPar, профиль и трекер откликов."
      />
    </Container>
  );
};
