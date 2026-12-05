import { useState, type FormEvent, type ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import {
  useAdminPayments,
  useAdminPlans,
  useAdminSubscriptions,
  useFeatureAccess,
  useGrantSubscription,
  useRevokeSubscription,
  useSetFeatureAccess,
  useUpdatePlan,
} from '../../../queries/billing';
import { radius, useTokens } from '../../../theme/tokens';
import type { AdminSubscription, JobsMode, Plan } from '../../../types';
import { ConfirmDialog } from '../../ui';
import { PAYMENT_STATUS, date, errorText, money, subscriptionState } from '../../../pages/BillingPage/format';
import { SectionHeader } from '../common';

const MODES: { value: JobsMode; label: string; hint: string }[] = [
  { value: 'off', label: 'Выключен', hint: 'Раздела нет ни у кого, кроме админа.' },
  { value: 'admin', label: 'Только админ', hint: 'Раздел в разработке: пользователи его не видят, тарифы скрыты.' },
  { value: 'paid', label: 'По подписке', hint: 'Пользователи видят тарифы; раздел открывается после оплаты.' },
  { value: 'all', label: 'Всем', hint: 'Раздел открыт всем вошедшим бесплатно.' },
];

const Card = ({ title, children }: { title: string; children: ReactNode }) => {
  const { c } = useTokens();
  return (
    <Box component="section" aria-label={title} sx={{ p: { xs: 2, sm: 2.5 }, border: `1px solid ${c.border}`, borderRadius: `${radius.lg}px`, backgroundColor: c.surface }}>
      <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 650, mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
};

const AccessCard = () => {
  const current = useFeatureAccess();
  const save = useSetFeatureAccess();
  const [mode, setMode] = useState<JobsMode | ''>('');
  if (current.isPending) return <Skeleton variant="rounded" height={140} />;
  const saved = current.data?.jobs_mode ?? 'admin';
  const value = mode || saved;
  const hint = MODES.find((m) => m.value === value)?.hint;

  return (
    <Card title="Доступ к разделу «Вакансии»">
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel id="jobs-mode">Режим</InputLabel>
          <Select labelId="jobs-mode" label="Режим" value={value} onChange={(e) => setMode(e.target.value as JobsMode)}>
            {MODES.map((m) => (
              <MenuItem key={m.value} value={m.value}>
                {m.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <Button variant="contained" disabled={value === saved || save.isPending} onClick={() => save.mutate(value, { onSuccess: () => setMode('') })}>
          Сохранить
        </Button>
        <Button component={RouterLink} to="/billing" variant="text">
          Страница подписки
        </Button>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
        {hint} Оплата сейчас тестовая (заглушка): деньги не списываются.
      </Typography>
      {save.isError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(save.error, 'Не удалось сохранить режим')}
        </Alert>
      )}
    </Card>
  );
};

const GrantCard = ({ plans }: { plans: Plan[] }) => {
  const grant = useGrantSubscription();
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState('');
  const [days, setDays] = useState('30');
  const planCode = plan || plans[0]?.code || '';
  const daysNumber = Number(days);
  const valid = email.includes('@') && !!planCode && Number.isInteger(daysNumber) && daysNumber >= 1 && daysNumber <= 366;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    grant.mutate({ email: email.trim(), plan_code: planCode, days: daysNumber }, { onSuccess: () => setEmail('') });
  };

  return (
    <Card title="Выдать подписку без оплаты">
      <Box component="form" onSubmit={submit}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField label="Email пользователя" size="small" type="email" value={email} onChange={(e) => setEmail(e.target.value)} sx={{ flex: 2 }} />
          <FormControl size="small" sx={{ flex: 1, minWidth: 160 }}>
            <InputLabel id="grant-plan">Тариф</InputLabel>
            <Select labelId="grant-plan" label="Тариф" value={planCode} onChange={(e) => setPlan(e.target.value)}>
              {plans.map((p) => (
                <MenuItem key={p.code} value={p.code}>
                  {p.title}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Дней"
            size="small"
            type="number"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            slotProps={{ htmlInput: { min: 1, max: 366 } }}
            sx={{ width: { md: 110 } }}
          />
          <Button type="submit" variant="contained" disabled={!valid || grant.isPending}>
            Выдать
          </Button>
        </Stack>
      </Box>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
        Если подписка уже действует, срок продлевается на указанное число дней.
      </Typography>
      {grant.isSuccess && (
        <Alert severity="success" sx={{ mt: 1.5 }}>
          {grant.data.user_email}: доступ до {date(grant.data.current_period_end)}
        </Alert>
      )}
      {grant.isError && (
        <Alert severity="error" sx={{ mt: 1.5 }}>
          {errorText(grant.error, 'Не удалось выдать подписку')}
        </Alert>
      )}
    </Card>
  );
};

const PROVIDERS: Record<string, string> = { mock: 'Тест', manual: 'Вручную' };

const SubscriptionsCard = () => {
  const list = useAdminSubscriptions();
  const revoke = useRevokeSubscription();
  const [target, setTarget] = useState<AdminSubscription | null>(null);
  const items = list.data?.items ?? [];

  return (
    <Card title={`Подписки${list.data ? ` · ${list.data.total}` : ''}`}>
      {list.isPending ? (
        <Skeleton variant="rounded" height={120} />
      ) : items.length === 0 ? (
        <Typography color="text.secondary">Подписок пока нет.</Typography>
      ) : (
        <TableContainer>
          <Table size="small" aria-label="Подписки">
            <TableHead>
              <TableRow>
                <TableCell>Пользователь</TableCell>
                <TableCell>Тариф</TableCell>
                <TableCell>Состояние</TableCell>
                <TableCell>До</TableCell>
                <TableCell>Источник</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((s) => (
                <TableRow key={s.id}>
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>{s.user_email}</TableCell>
                  <TableCell>{s.plan_title}</TableCell>
                  <TableCell>
                    <Chip size="small" color={s.is_effective ? 'success' : 'default'} label={subscriptionState(s)} />
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{date(s.current_period_end)}</TableCell>
                  <TableCell>{PROVIDERS[s.provider] ?? s.provider}</TableCell>
                  <TableCell align="right">
                    {s.is_effective && (
                      <Button size="small" color="error" onClick={() => setTarget(s)}>
                        Отозвать
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <ConfirmDialog
        open={!!target}
        title="Отозвать подписку?"
        description={target ? `${target.user_email} сразу потеряет доступ к платным функциям. Деньги автоматически не возвращаются.` : undefined}
        confirmText="Отозвать"
        danger
        loading={revoke.isPending}
        onConfirm={() => target && revoke.mutate(target.id, { onSettled: () => setTarget(null) })}
        onClose={() => setTarget(null)}
      />
    </Card>
  );
};

const PaymentsCard = () => {
  const list = useAdminPayments();
  const items = list.data?.items ?? [];
  return (
    <Card title={`Платежи${list.data ? ` · ${list.data.total}` : ''}`}>
      {list.isPending ? (
        <Skeleton variant="rounded" height={120} />
      ) : items.length === 0 ? (
        <Typography color="text.secondary">Платежей пока нет.</Typography>
      ) : (
        <TableContainer>
          <Table size="small" aria-label="Платежи">
            <TableHead>
              <TableRow>
                <TableCell>Дата</TableCell>
                <TableCell>Пользователь</TableCell>
                <TableCell>Тариф</TableCell>
                <TableCell align="right">Сумма</TableCell>
                <TableCell>Статус</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{date(p.created_at)}</TableCell>
                  <TableCell sx={{ overflowWrap: 'anywhere' }}>{p.user_email}</TableCell>
                  <TableCell>{p.plan_title}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {money(p.amount_minor, p.currency)}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" variant="outlined" color={PAYMENT_STATUS[p.status].color} label={PAYMENT_STATUS[p.status].label} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
};

const PlanRow = ({ plan }: { plan: Plan }) => {
  const update = useUpdatePlan();
  const [price, setPrice] = useState(String(plan.price_minor / 100));
  const priceMinor = Math.round(Number(price.replace(',', '.')) * 100);
  const valid = price.trim() !== '' && Number.isFinite(priceMinor) && priceMinor >= 0;
  const dirty = valid && priceMinor !== plan.price_minor;

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} sx={{ py: 1 }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {plan.title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {plan.code} · {plan.period_days} дн.
        </Typography>
      </Box>
      <TextField
        label="Цена, ₽"
        size="small"
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        error={!valid}
        slotProps={{ htmlInput: { inputMode: 'decimal' } }}
        sx={{ width: { sm: 130 } }}
      />
      <Button variant="outlined" size="small" disabled={!dirty || update.isPending} onClick={() => update.mutate({ code: plan.code, data: { price_minor: priceMinor } })}>
        Сохранить
      </Button>
      <FormControlLabel
        control={<Switch checked={plan.is_active} disabled={update.isPending} onChange={(_, checked) => update.mutate({ code: plan.code, data: { is_active: checked } })} />}
        label="Продаётся"
      />
    </Stack>
  );
};

const PlansCard = ({ plans }: { plans: Plan[] }) => (
  <Card title="Тарифы">
    <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />}>
      {plans.map((p) => (
        <PlanRow key={`${p.code}:${p.price_minor}`} plan={p} />
      ))}
    </Stack>
  </Card>
);

export const AdminBilling = () => {
  const plans = useAdminPlans();
  return (
    <Box>
      <SectionHeader title="Подписки" count="Платный доступ к разделу «Вакансии» · оплата пока на заглушке" />
      <Stack spacing={2.5}>
        <AccessCard />
        {plans.data && <GrantCard plans={plans.data} />}
        <SubscriptionsCard />
        <PaymentsCard />
        {plans.data ? <PlansCard plans={plans.data} /> : <Skeleton variant="rounded" height={120} />}
        <Typography variant="caption" color="text.secondary">
          Все изменения на этой странице пишутся в журнал действий администратора.
        </Typography>
      </Stack>
    </Box>
  );
};
