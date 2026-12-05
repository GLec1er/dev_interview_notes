import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
beforeEach(() => localStorage.clear());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = {
  id: 'u1',
  email: 'a@b.c',
  first_name: 'A',
  last_name: 'B',
  is_admin: false,
  is_active: true,
};

const guest = () =>
  server.use(
    http.get(`${BASE}/auth/me`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
    http.post(`${BASE}/auth/refresh`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
    http.get(`${BASE}/*`, () => HttpResponse.json({})),
  );

const cards = () => screen.getAllByRole('article');
const titles = () => cards().map((a) => within(a).getByRole('link').textContent);

describe('SystemDesignPage', () => {
  it('показывает направления группами и фильтрует поиском, технологией и направлением', async () => {
    guest();
    const { router } = renderRoutes('/system-design');
    await screen.findByRole('heading', { name: 'System Design по шагам' });
    expect(cards()).toHaveLength(23);
    expect(screen.getByRole('region', { name: 'Классика интервью' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Начать с Proximity Service/ })).toHaveAttribute(
      'href',
      '/system-design/ch1',
    );

    fireEvent.change(screen.getByRole('searchbox', { name: /Система, задача/ }), {
      target: { value: 'hotel' },
    });
    await waitFor(() => expect(titles()).toEqual(['Hotel Reservation']));
    expect(router.state.location.search).toBe('?q=hotel');

    // клик по технологии на карточке — фильтр по ней, поиск остаётся
    fireEvent.change(screen.getByRole('searchbox', { name: /Система, задача/ }), {
      target: { value: '' },
    });
    const zk = within(screen.getByRole('region', { name: /System Design Interview/ })).getAllByRole(
      'button',
      { name: 'ZooKeeper' },
    )[0];
    fireEvent.click(zk);
    await waitFor(() => expect(titles()).toEqual(['Distributed Message Queue', 'Digital Wallet']));

    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Направления' })).getByRole('button', {
        name: /Data Engineering/,
      }),
    );
    await waitFor(() => expect(screen.getByText('Ничего не нашлось')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    await waitFor(() => expect(cards()).toHaveLength(23));
    expect(router.state.location.search).toBe('');
  });

  it('гостю берёт прогресс из localStorage: «Продолжить» и шаги на карточке', async () => {
    guest();
    localStorage.setItem('sd-lab-ch7', JSON.stringify({ v: 1, step: 3, done: 3 }));
    // React-лаба пишет done как {id шага: true}
    const all = { req: true, est: true, api: true, hld: true, deep: true, sum: true };
    localStorage.setItem('sd-lab-ch2', JSON.stringify({ v: 1, step: 5, done: all }));
    renderRoutes('/system-design?status=started');
    await waitFor(() => expect(titles()).toEqual(['Nearby Friends', 'Hotel Reservation']));
    expect(screen.getByLabelText('Глава пройдена')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Продолжить: Hotel Reservation · 3 из 6/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('Пройдено 3 из 6 · шаг «Дизайн на карте»')).toBeInTheDocument();
  });

  it('вошедшему берёт прогресс с сервера и отмечает пройденные главы', async () => {
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/sd-progress`, () =>
        HttpResponse.json({
          items: [
            { chapter: 'ch2', step: 5, done: 6, updated_at: '2026-12-05T10:00:00Z' },
            { chapter: 'ch17', step: 1, done: 1, updated_at: '2026-12-04T10:00:00Z' },
          ],
        }),
      ),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [] })),
    );
    renderRoutes('/system-design?sort=recent');
    await screen.findByLabelText('Глава пройдена');
    expect(titles().slice(0, 2)).toEqual(['Nearby Friends', 'LLM Inference Service']);
    expect(
      screen.getByRole('link', { name: /Продолжить: LLM Inference Service/ }),
    ).toBeInTheDocument();
  });
});
