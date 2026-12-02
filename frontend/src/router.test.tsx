import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { act, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import api from './services/api';
import { renderRoutes } from './test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: false, is_active: true };

const asAnonymous = () =>
  server.use(
    http.get(`${BASE}/auth/me`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
    http.post(`${BASE}/auth/refresh`, () => HttpResponse.json({ detail: 'no' }, { status: 401 })),
  );

const asUser = (overrides: Record<string, unknown> = {}) =>
  server.use(
    http.get(`${BASE}/auth/me`, () => HttpResponse.json({ ...user, ...overrides })),
    // всё остальное, что дёргают страницы: пустой список
    http.get(`${BASE}/*`, () => HttpResponse.json({ items: [], total: 0, is_completed: false })),
  );

describe('router', () => {
  it('shows a 404 page for an unknown URL', async () => {
    asAnonymous();
    renderRoutes('/no/such/page');
    expect(await screen.findByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument();
  });

  it('redirects an authenticated user away from /login', async () => {
    asUser();
    const { router } = renderRoutes('/login');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('redirects an authenticated user from /login to returnTo', async () => {
    asUser();
    const { router } = renderRoutes({ pathname: '/login', state: { returnTo: '/favorites' } });
    await waitFor(() => expect(router.state.location.pathname).toBe('/favorites'));
  });

  it('ignores an external returnTo', async () => {
    asUser();
    const { router } = renderRoutes({ pathname: '/login', state: { returnTo: '//evil.example' } });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('sends an anonymous user from a protected page to /login with returnTo', async () => {
    asAnonymous();
    const { router } = renderRoutes('/favorites?x=1');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ returnTo: '/favorites?x=1' });
  });

  it('on session expiry resets the user and redirects to /login with returnTo', async () => {
    asUser();
    server.use(
      http.get(`${BASE}/expired`, () => HttpResponse.json({ detail: 'expired' }, { status: 401 })),
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.json({ detail: 'expired' }, { status: 401 })),
    );
    const { router } = renderRoutes('/favorites');
    await waitFor(() => expect(router.state.location.pathname).toBe('/favorites'));
    await waitFor(() => expect(router.state.navigation.state).toBe('idle'));
    await screen.findByRole('main');

    await act(async () => {
      await api.get('/expired').catch(() => undefined);
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.state).toEqual({ returnTo: '/favorites' });
  });

  it('does not log out on a network failure during refresh', async () => {
    asUser();
    server.use(
      http.get(`${BASE}/flaky`, () => HttpResponse.json({ detail: 'expired' }, { status: 401 })),
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.error()),
    );
    const { router } = renderRoutes('/favorites');
    await screen.findByRole('main');
    await act(async () => {
      await api.get('/flaky').catch(() => undefined);
    });
    expect(router.state.location.pathname).toBe('/favorites');
  });

  it('redirects a non-admin away from /admin and shows 404 for an unknown admin section', async () => {
    asUser();
    const { router } = renderRoutes('/admin/users');
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('shows 404 for an unknown admin section', async () => {
    asUser({ is_admin: true });
    renderRoutes('/admin/nope');
    expect(await screen.findByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument();
  });

  it('redirects /admin to the first section', async () => {
    asUser({ is_admin: true });
    const { router } = renderRoutes('/admin');
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/questions'));
  });
});
