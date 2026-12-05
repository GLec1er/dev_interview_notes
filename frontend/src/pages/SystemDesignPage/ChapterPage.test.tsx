import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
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

const guest = () => [
  http.get(`${BASE}/auth/me`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
  http.post(`${BASE}/auth/refresh`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
];
const saved = () => JSON.parse(localStorage.getItem('sd-lab-ch7') || 'null');
const stepper = async () =>
  within(await screen.findByRole('navigation', { name: 'Шаги проектирования' }));
const current = async () =>
  (await stepper())
    .getAllByRole('button')
    .findIndex((b) => b.getAttribute('aria-current') === 'step');
const heading = () => screen.findByRole('heading', { level: 1, name: /Hotel Reservation/ });

describe('SystemDesignChapterPage', () => {
  it('гостю открывает главу на React, хранит прогресс в браузере и ничего не шлёт на сервер', async () => {
    const calls: string[] = [];
    server.use(
      ...guest(),
      http.all(`${BASE}/me/sd-progress/*`, ({ request }) => {
        calls.push(request.method);
        return HttpResponse.json({});
      }),
      http.get(`${BASE}/*`, () => HttpResponse.json({})),
    );
    renderRoutes('/system-design/ch7');
    await heading();
    expect(screen.getAllByText(/войдите, чтобы сохранять/).length).toBeGreaterThan(0);
    expect(document.querySelector('iframe')).toBeNull();

    fireEvent.click((await stepper()).getByRole('button', { name: /Оценка нагрузки/ }));
    expect(await current()).toBe(1);
    await waitFor(() => expect(saved()).toMatchObject({ v: 1, step: 1, visited: { req: true } }));
    expect(window.location.hash).toBe('#est');
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toEqual([]);
  });

  it('вошедшему открывает главу с состоянием с сервера и сохраняет изменения одним PUT', async () => {
    const puts: { state: Record<string, unknown> }[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/sd-progress/ch7`, () =>
        HttpResponse.json({
          chapter: 'ch7',
          state: { v: 1, step: 2, visited: { req: true, est: true } },
          updated_at: '2026-12-05T10:00:00Z',
        }),
      ),
      http.put(`${BASE}/me/sd-progress/ch7`, async ({ request }) => {
        puts.push((await request.json()) as { state: Record<string, unknown> });
        return HttpResponse.json({ chapter: 'ch7', state: {}, updated_at: null });
      }),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [] })),
    );
    localStorage.setItem('sd-lab-ch7', JSON.stringify({ v: 1, step: 0 }));
    renderRoutes('/system-design/ch7');
    await heading();
    // шаг «API и данные» с сервера, а не нулевой из браузера
    expect(await current()).toBe(2);
    expect(screen.getAllByText('Прогресс сохраняется в аккаунте').length).toBeGreaterThan(0);

    const nav = await stepper();
    fireEvent.click(nav.getByRole('button', { name: /Требования/ }));
    fireEvent.click(nav.getByRole('button', { name: /Оценка нагрузки/ }));
    // серия изменений уходит одним PUT с последним состоянием
    await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 });
    expect(puts[0].state).toMatchObject({
      v: 1,
      step: 1,
      visited: { req: true, est: true, api: true },
    });
    // число пройденных шагов для каталога: оценка и API посещены, требования не проверены
    expect(puts[0].state.done).toBe(2);
    await waitFor(() => expect(localStorage.getItem('sd-lab-dirty-ch7')).toBeNull());
  });

  it('переносит прогресс гостя в аккаунт, если на сервере пусто', async () => {
    const puts: unknown[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/sd-progress/ch7`, () =>
        HttpResponse.json({ chapter: 'ch7', state: null, updated_at: null }),
      ),
      http.put(`${BASE}/me/sd-progress/ch7`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json({ chapter: 'ch7', state: {}, updated_at: null });
      }),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [] })),
    );
    localStorage.setItem('sd-lab-ch7', JSON.stringify({ v: 1, step: 2 }));
    renderRoutes('/system-design/ch7');
    await heading();
    expect(puts).toEqual([{ state: { v: 1, step: 2 } }]);
    expect(await current()).toBe(2);
  });

  it('карта: эталон раскладывается, отмена и повтор работают', async () => {
    server.use(
      ...guest(),
      http.get(`${BASE}/*`, () => HttpResponse.json({})),
    );
    localStorage.setItem('sd-lab-ch7', JSON.stringify({ v: 1, step: 3 }));
    renderRoutes('/system-design/ch7');
    // у кнопки подсказка MUI, она же доступное имя
    const ref = await screen.findByRole('button', { name: /^Эталон под текущий сценарий/ });
    const nodes = () => document.querySelectorAll('.sdn').length;
    expect(nodes()).toBe(0);
    expect(screen.getByRole('button', { name: 'Отменить (⌘Z)' })).toBeDisabled();

    fireEvent.click(ref);
    await waitFor(() => expect(nodes()).toBeGreaterThan(3));
    const n = nodes();
    await waitFor(() => expect(saved().graph.nodes).toHaveLength(n));

    fireEvent.click(screen.getByRole('button', { name: 'Отменить (⌘Z)' }));
    await waitFor(() => expect(nodes()).toBe(0));
    fireEvent.click(screen.getByRole('button', { name: 'Повторить (⌘⇧Z)' }));
    await waitFor(() => expect(nodes()).toBe(n));
  });

  it('неизвестная глава — 404', async () => {
    server.use(http.get(`${BASE}/*`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })));
    renderRoutes('/system-design/ch99');
    expect(
      await screen.findByText('Страница не найдена', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Шаги проектирования' }),
    ).not.toBeInTheDocument();
  });
});
