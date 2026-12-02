import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: false, is_active: true };
const UUID = '11111111-2222-4333-8444-555555555555';
const question = {
  id: UUID,
  slug: 'what-is-gil',
  title: 'Что такое GIL',
  content: [],
  difficulty: 'easy',
  is_published: true,
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
  category_id: 'c1',
  category: { id: 'c1', name: 'Python', slug: 'python', is_active: true },
  companies: [],
  answers: [],
  next_slug: 'next-one',
  next_id: 'n1',
  prev_slug: 'prev-one',
  prev_id: 'p1',
};

const setup = () => {
  const calls: string[] = [];
  server.use(
    http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
    http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
    http.get(`${BASE}/questions/by-slug/what-is-gil`, ({ request }) => {
      calls.push(new URL(request.url).pathname);
      return HttpResponse.json(question);
    }),
    http.get(`${BASE}/questions/${UUID}`, ({ request }) => {
      calls.push(new URL(request.url).pathname);
      return HttpResponse.json(question);
    }),
    http.get(`${BASE}/questions/:id/is-completed`, ({ request }) => {
      calls.push(new URL(request.url).pathname);
      return HttpResponse.json({ is_completed: false });
    }),
    http.get(`${BASE}/questions/:id/is-favorited`, ({ request }) => {
      calls.push(new URL(request.url).pathname);
      return HttpResponse.json({ is_favorited: false });
    }),
    http.get(`${BASE}/*`, () => HttpResponse.json({ items: [], total: 0 })),
  );
  return calls;
};

describe('QuestionDetailPage', { timeout: 15000 }, () => {
  it('loads by slug, links to previous and next questions, and does not poll is-completed', async () => {
    const calls = setup();
    renderRoutes('/questions/what-is-gil');
    expect(await screen.findByText('Что такое GIL', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Следующий/ })).toHaveAttribute('href', '/questions/next-one');
    expect(screen.getByRole('link', { name: /Предыдущий/ })).toHaveAttribute('href', '/questions/prev-one');
    await waitFor(() => expect(calls.some((p) => p.endsWith('/by-slug/what-is-gil'))).toBe(true));
    expect(calls.filter((p) => p.includes('is-completed') || p.includes('is-favorited'))).toEqual([]);
  });

  it('replaces a uuid URL with the slug URL', async () => {
    setup();
    const { router } = renderRoutes(`/questions/${UUID}`);
    await waitFor(() => expect(router.state.location.pathname).toBe('/questions/what-is-gil'), { timeout: 8000 });
  });
});
