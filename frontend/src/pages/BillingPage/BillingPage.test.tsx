import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';
import type { Access, Payment, Plan } from '../../types';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: false, is_active: true };
const PAY_ID = '11111111-2222-4333-8444-555555555555';
const plan: Plan = {
  code: 'pro_month',
  title: 'Pro · месяц',
  description: 'Подбор вакансий',
  price_minor: 49000,
  currency: 'RUB',
  period_days: 30,
  features: ['jobs.feed', 'jobs.queue'],
  limits: {},
  is_active: true,
};
const noAccess: Access = { features: [], limits: {}, subscription: null, can_purchase: true, jobs_mode: null };
const paidAccess: Access = {
  features: ['jobs.feed', 'jobs.queue'],
  limits: { 'jobs.queue.daily': 10 },
  subscription: {
    id: 's1',
    plan_code: 'pro_month',
    plan_title: 'Pro · месяц',
    status: 'active',
    current_period_start: '2026-12-05T00:00:00Z',
    current_period_end: '2027-01-04T00:00:00Z',
    cancel_at_period_end: false,
    provider: 'mock',
    is_effective: true,
  },
  can_purchase: true,
  jobs_mode: null,
};
const payment = (status: Payment['status']): Payment => ({
  id: PAY_ID,
  plan_code: 'pro_month',
  plan_title: 'Pro · месяц',
  amount_minor: 49000,
  currency: 'RUB',
  status,
  provider: 'mock',
  confirmation_url: status === 'pending' ? `/billing/mock-checkout/${PAY_ID}` : null,
  created_at: '2026-12-05T00:00:00Z',
  paid_at: status === 'succeeded' ? '2026-12-05T00:01:00Z' : null,
});

describe('BillingPage', () => {
  it('goes through the mock checkout and shows the active subscription', async () => {
    let paid = false;
    const completed: unknown[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/access`, () => HttpResponse.json(paid ? paidAccess : noAccess)),
      http.get(`${BASE}/billing/plans`, () => HttpResponse.json([plan])),
      http.get(`${BASE}/billing/payments`, () => HttpResponse.json(paid ? [payment('succeeded')] : [])),
      http.get(`${BASE}/billing/payments/${PAY_ID}`, () => HttpResponse.json(payment(paid ? 'succeeded' : 'pending'))),
      http.post(`${BASE}/billing/checkout`, () => HttpResponse.json(payment('pending'), { status: 201 })),
      http.post(`${BASE}/billing/payments/${PAY_ID}/mock-complete`, async ({ request }) => {
        completed.push(await request.json());
        paid = true;
        return HttpResponse.json(payment('succeeded'));
      }),
    );
    const { router } = renderRoutes('/billing');

    expect(await screen.findByText('Подписки нет. Выберите тариф ниже.')).toBeInTheDocument();
    const tariffs = screen.getByRole('region', { name: 'Тарифы' });
    fireEvent.click(await within(tariffs).findByRole('button', { name: 'Оформить' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/billing/mock-checkout/${PAY_ID}`));
    expect(await screen.findByText(/заглушка платёжной системы/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Оплатить/ }));

    await waitFor(() => expect(router.state.location.search).toBe(`?payment=${PAY_ID}`));
    expect(completed).toEqual([{ outcome: 'succeeded' }]);
    expect(await screen.findByText(/Оплата прошла/)).toBeInTheDocument();
    expect(await screen.findByText('Действует')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Продлить' })).toBeInTheDocument();
    // Раздел «Вакансии» появился в навигации
    expect(screen.getAllByRole('link', { name: 'Вакансии' }).length).toBeGreaterThan(0);
  });

  it('is a 404 when the section is hidden from the user', async () => {
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/access`, () => HttpResponse.json({ ...noAccess, can_purchase: false })),
    );
    renderRoutes('/billing');
    expect(await screen.findByText('Страница не найдена')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Вакансии' })).not.toBeInTheDocument();
  });
});
