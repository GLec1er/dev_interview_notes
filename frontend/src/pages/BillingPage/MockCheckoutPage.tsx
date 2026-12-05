import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Container, Skeleton, Stack, Typography } from '@mui/material';
import { ScienceOutlined } from '@mui/icons-material';
import { useCompleteMockPayment, usePayment } from '../../queries/billing';
import { radius, useTokens } from '../../theme/tokens';
import { NotFoundPage } from '../NotFoundPage';
import { PAYMENT_STATUS, errorText, money } from './format';

/**
 * Заглушка платёжной страницы (PAYMENTS_PROVIDER=mock). Повторяет путь настоящей оплаты:
 * пользователь подтверждает или отклоняет платёж и возвращается на /billing?payment=<id>.
 */
export const MockCheckoutPage = () => {
  const { paymentId } = useParams();
  const { c } = useTokens();
  const navigate = useNavigate();
  const payment = usePayment(paymentId);
  const complete = useCompleteMockPayment();

  if (payment.isPending) {
    return (
      <Container maxWidth="sm" sx={{ py: 8 }}>
        <Skeleton variant="rounded" height={260} />
      </Container>
    );
  }
  if (!payment.data) return <NotFoundPage />;

  const p = payment.data;
  const finish = (outcome: 'succeeded' | 'canceled') =>
    complete.mutate({ id: p.id, outcome }, { onSuccess: () => navigate(`/billing?payment=${p.id}`, { replace: true }) });

  return (
    <Container maxWidth="sm" sx={{ py: { xs: 4, md: 8 } }}>
      <Box sx={{ p: { xs: 2.5, sm: 4 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2, color: c.textMuted }}>
          <ScienceOutlined fontSize="small" aria-hidden />
          <Typography variant="overline">Тестовая оплата</Typography>
        </Stack>
        <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>
          {p.plan_title}
        </Typography>
        <Typography variant="h4" component="p" sx={{ fontWeight: 700, my: 1.5 }}>
          {money(p.amount_minor, p.currency)}
        </Typography>
        <Alert severity="warning" sx={{ mb: 3 }}>
          Это заглушка платёжной системы: карта не нужна, деньги не списываются. Кнопки ниже ведут себя так же, как ответ настоящего провайдера.
        </Alert>

        {p.status === 'pending' ? (
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant="contained"
              size="large"
              disabled={complete.isPending}
              onClick={() => finish('succeeded')}
              startIcon={complete.isPending ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              Оплатить {money(p.amount_minor, p.currency)}
            </Button>
            <Button size="large" color="inherit" disabled={complete.isPending} onClick={() => finish('canceled')}>
              Отказаться
            </Button>
          </Stack>
        ) : (
          <Stack spacing={2} alignItems="flex-start">
            <Typography>Статус платежа: {PAYMENT_STATUS[p.status].label.toLowerCase()}.</Typography>
            <Button component={RouterLink} to="/billing" variant="outlined">
              К подписке
            </Button>
          </Stack>
        )}
        {complete.isError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {errorText(complete.error, 'Не удалось завершить платёж. Попробуйте позже.')}
          </Alert>
        )}
      </Box>
    </Container>
  );
};
