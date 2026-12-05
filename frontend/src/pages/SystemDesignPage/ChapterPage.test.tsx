import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { screen, waitFor } from '@testing-library/react';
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

const frame = async () =>
  (await screen.findByTitle('Глава 7. Hotel Reservation')) as HTMLIFrameElement;
const fromFrame = (f: HTMLIFrameElement, data: unknown) =>
  window.dispatchEvent(
    new MessageEvent('message', { data, origin: window.location.origin, source: f.contentWindow }),
  );

describe('SystemDesignChapterPage', () => {
  it('гостю открывает главу в iframe со встроенным режимом и ничего не шлёт на сервер', async () => {
    const calls: string[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
      http.all(`${BASE}/me/sd-progress/*`, ({ request }) => {
        calls.push(request.method);
        return HttpResponse.json({});
      }),
      http.get(`${BASE}/*`, () => HttpResponse.json({})),
    );
    renderRoutes('/system-design/ch7');
    const f = await frame();
    expect(f.getAttribute('src')).toBe('/sd-lab/ch7/index.html?embed=1&theme=dark&lang=ru');
    expect(screen.getByText(/войдите, чтобы сохранять/)).toBeInTheDocument();
    fromFrame(f, { type: 'sd-lab:save', chapter: 'ch7', state: { v: 1, step: 2 } });
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toEqual([]);
  });

  it('вошедшему кладёт состояние с сервера в localStorage до загрузки главы и сохраняет изменения', async () => {
    const puts: unknown[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/sd-progress/ch7`, () =>
        HttpResponse.json({
          chapter: 'ch7',
          state: { v: 1, step: 3 },
          updated_at: '2026-12-05T10:00:00Z',
        }),
      ),
      http.put(`${BASE}/me/sd-progress/ch7`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json({ chapter: 'ch7', state: {}, updated_at: null });
      }),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [] })),
    );
    localStorage.setItem('sd-lab-ch7', JSON.stringify({ v: 1, step: 0 }));
    renderRoutes('/system-design/ch7');
    const f = await frame();
    expect(JSON.parse(localStorage.getItem('sd-lab-ch7')!)).toEqual({ v: 1, step: 3 });
    expect(screen.getByText('Прогресс сохраняется в аккаунте')).toBeInTheDocument();

    // чужие сообщения и другие главы игнорируются, серия сохранений уходит одним PUT
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'sd-lab:save', chapter: 'ch7', state: { v: 1, step: 9 } },
        origin: 'https://evil.example',
      }),
    );
    fromFrame(f, { type: 'sd-lab:save', chapter: 'ch8', state: { v: 1, step: 9 } });
    fromFrame(f, { type: 'sd-lab:save', chapter: 'ch7', state: { v: 1, step: 4 } });
    fromFrame(f, { type: 'sd-lab:save', chapter: 'ch7', state: { v: 1, step: 5 } });
    await waitFor(() => expect(puts).toEqual([{ state: { v: 1, step: 5 } }]), { timeout: 3000 });
    expect(localStorage.getItem('sd-lab-dirty-ch7')).toBeNull();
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
    await frame();
    expect(puts).toEqual([{ state: { v: 1, step: 2 } }]);
  });

  it('неизвестная глава — 404', async () => {
    server.use(http.get(`${BASE}/*`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })));
    renderRoutes('/system-design/ch99');
    expect(
      await screen.findByText('Страница не найдена', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByTitle(/^Глава/)).not.toBeInTheDocument();
  });
});
