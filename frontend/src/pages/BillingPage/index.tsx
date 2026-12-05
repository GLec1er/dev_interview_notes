import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, CircularProgress, Container, Skeleton, Stack, Typography } from '@mui/material';
import { CheckCircleOutline } from '@mui/icons-material';
import { useAccess } from '../../queries/access';
import { useCheckout, useMyPayments, usePayment, usePlans, useSubscriptionAction } from '../../queries/billing';
import { ConfirmDialog, PageHeader } from '../../components/ui';
import { radius, useTokens, wideFrame } from '../../theme/tokens';
import type { Access, Payment, Plan } from '../../types';
import { NotFoundPage } from '../NotFoundPage';
import { FEATURE_LABELS, PAYMENT_STATUS, date, errorText, money, subscriptionState } from './format';

const Panel = ({ title, children }: { title: string; children: React.ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 3 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 650, mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
};

/** Итог оплаты после возврата со страницы провайдера: `/billing?payment=<id>`. */
const PaymentResult = ({ id }: { id: string }) => {
  const payment = usePayment(id).data;
  if (!payment) return null;
  if (payment.status === 'succeeded') return <Alert severity="success">Оплата прошла: подписка «{payment.plan_title}» активна.</Alert>;
  if (payment.status === 'pending') return <Alert severity="info">Платёж ещё не завершён.</Alert>;
  return <Alert severity="warning">Оплата не прошла, деньги не списаны. Можно попробовать снова.</Alert>;
};

const CurrentSubscription = ({ access }: { access: Access }) => {
  const sub = access.subscription;
  const action = useSubscriptionAction();
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (!sub || !sub.is_effective) {
    return (
      <Panel title="Подписка">
        <Typography color="text.secondary">
          {sub ? `Подписка «${sub.plan_title}» закончилась ${date(sub.current_period_end)}.` : 'Подписки нет. Выберите тариф ниже.'}
        </Typography>
      </Panel>
    );
  }

  return (
    <Panel title="Подписка">
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }} justifyContent="space-between">
        <Box>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
            <Typography variant="h6" component="p">
              {sub.plan_title}
            </Typography>
            <Chip size="small" color={sub.cancel_at_period_end ? 'default' : 'success'} label={subscriptionState(sub)} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {sub.cancel_at_period_end ? 'Доступ сохранится до ' : 'Оплачено до '}
            {date(sub.current_period_end)}
            {sub.provider === 'manual' && ' · выдана администратором'}
          </Typography>
        </Box>
        {sub.cancel_at_period_end ? (
          <Button variant="outlined" disabled={action.isPending} onClick={() => action.mutate('resume')}>
            Возобновить продление
          </Button>
        ) : (
          <Button color="inherit" disabled={action.isPending} onClick={() => setConfirmCancel(true)}>
            Отменить продление
          </Button>
        )}
      </Stack>
      {action.isError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {errorText(action.error, 'Не удалось изменить подписку. Попробуйте позже.')}
        </Alert>
      )}
      <ConfirmDialog
        open={confirmCancel}
        title="Отменить продление?"
        description={`Доступ сохранится до ${date(sub.current_period_end)}, потом подписка закончится.`}
        confirmText="Отменить продление"
        cancelText="Оставить"
        loading={action.isPending}
        onConfirm={() => action.mutate('cancel', { onSettled: () => setConfirmCancel(false) })}
        onClose={() => setConfirmCancel(false)}
      />
    </Panel>
  );
};

const PlanCard = ({ plan, extending }: { plan: Plan; extending: boolean }) => {
  const { c } = useTokens();
  const navigate = useNavigate();
  const checkout = useCheckout();

  const buy = () =>
    checkout.mutate(plan.code, {
      onSuccess: (payment) => {
        const url = payment.confirmation_url;
        if (!url) return;
        // Заглушка оплаты живёт на сайте; страница реального провайдера — внешний адрес
        if (url.startsWith('/')) navigate(url);
        else window.location.assign(url);
      },
    });

  return (
    <Box sx={{ p: 2.5, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <Box>
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650 }}>
          {plan.title}
        </Typography>
        <Typography variant="h5" component="p" sx={{ fontWeight: 700, mt: 0.5 }}>
          {money(plan.price_minor, plan.currency)}
          <Typography component="span" variant="body2" color="text.secondary">
            {' '}
            за {plan.period_days} дн.
          </Typography>
        </Typography>
        {plan.description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {plan.description}
          </Typography>
        )}
      </Box>
      <Stack component="ul" spacing={0.75} sx={{ m: 0, p: 0, listStyle: 'none', flex: 1 }}>
        {plan.features.map((f) => (
          <Stack component="li" key={f} direction="row" spacing={1} alignItems="flex-start">
            <CheckCircleOutline fontSize="small" sx={{ color: c.accent, mt: '1px' }} aria-hidden />
            <Typography variant="body2">{FEATURE_LABELS[f] ?? f}</Typography>
          </Stack>
        ))}
      </Stack>
      {checkout.isError && <Alert severity="error">{errorText(checkout.error, 'Не удалось начать оплату. Попробуйте позже.')}</Alert>}
      <Button variant="contained" onClick={buy} disabled={checkout.isPending} startIcon={checkout.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
        {extending ? 'Продлить' : 'Оформить'}
      </Button>
    </Box>
  );
};

const PaymentHistory = ({ payments }: { payments: Payment[] }) => (
  <Panel title="История платежей">
    {payments.length === 0 ? (
      <Typography color="text.secondary">Платежей пока не было.</Typography>
    ) : (
      <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />}>
        {payments.map((p) => (
          <Stack key={p.id} direction="row" spacing={2} alignItems="center" sx={{ py: 1.25 }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 550 }} noWrap>
                {p.plan_title}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {date(p.created_at)}
                {p.provider === 'mock' && ' · тестовая оплата'}
              </Typography>
            </Box>
            <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
              {money(p.amount_minor, p.currency)}
            </Typography>
            <Chip size="small" variant="outlined" color={PAYMENT_STATUS[p.status].color} label={PAYMENT_STATUS[p.status].label} />
          </Stack>
        ))}
      </Stack>
    )}
  </Panel>
);

export const BillingPage = () => {
  const [params] = useSearchParams();
  const paymentId = params.get('payment') ?? undefined;
  const access = useAccess();
  const data = access.data;
  const visible = !!data && (data.can_purchase || !!data.subscription);
  const plans = usePlans(!!data?.can_purchase);
  const payments = useMyPayments(visible);

  if (access.isPending) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
        <Skeleton variant="rounded" height={160} sx={{ mt: 6 }} />
      </Container>
    );
  }
  if (access.isError) {
    return (
      <Container maxWidth={false} sx={{ ...wideFrame, py: 6 }}>
        <Alert severity="error">Не удалось загрузить подписку. Попробуйте позже.</Alert>
      </Container>
    );
  }
  if (!data || !visible) return <NotFoundPage />;

  const extending = !!data.subscription?.is_effective;

  return (
    <Container maxWidth={false} sx={{ ...wideFrame, pb: 6 }}>
      <PageHeader title="Подписка" description="Подписка открывает раздел «Вакансии»: подбор под профиль, очередь откликов и трекер." />
      <Stack spacing={3} sx={{ maxWidth: 960 }}>
        {data.jobs_mode && data.jobs_mode !== 'paid' && (
          <Alert severity="info">
            Режим доступа «{data.jobs_mode}»: пользователи эту страницу не видят. Оплата тестовая, деньги не списываются. Режим меняется в админке → «Подписки».
          </Alert>
        )}
        {paymentId && <PaymentResult id={paymentId} />}
        <CurrentSubscription access={data} />
        {data.can_purchase && (
          <Box component="section" aria-label="Тарифы">
            <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 650, mb: 1.5 }}>
              Тарифы
            </Typography>
            {plans.isPending ? (
              <Skeleton variant="rounded" height={220} />
            ) : (
              <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(260px, 1fr))' } }}>
                {(plans.data ?? []).map((plan) => (
                  <PlanCard key={plan.code} plan={plan} extending={extending} />
                ))}
              </Box>
            )}
          </Box>
        )}
        {payments.data && <PaymentHistory payments={payments.data} />}
      </Stack>
    </Container>
  );
};
