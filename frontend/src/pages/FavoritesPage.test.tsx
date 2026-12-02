import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderRoutes } from '../test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: false, is_active: true };
const item = { favorite_id: 'f1', question_id: 'q1', question_title: 'Про GIL', question_difficulty: 'easy', question_category_id: 'c1', question_category_name: 'Python', user_id: 'u1', added_at: '2026-01-01' };

describe('FavoritesPage', () => {
  it('removes a favorite and restores it with undo, without per-question status calls', async () => {
    let favorited = true;
    const urls: string[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: favorited ? ['q1'] : [] })),
      http.get(`${BASE}/questions/favorites/list`, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json(favorited ? { items: [item], total: 1 } : { items: [], total: 0 });
      }),
      http.delete(`${BASE}/questions/q1/favorite`, () => { favorited = false; return HttpResponse.json({}); }),
      http.post(`${BASE}/questions/q1/favorite`, () => { favorited = true; return HttpResponse.json({}); }),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [], total: 0 })),
    );
    renderRoutes('/favorites');
    expect(await screen.findByText('Про GIL')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Убрать «Про GIL» из избранного/ }));
    expect(await screen.findByText('Вопрос удалён из избранного')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Про GIL')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(await screen.findByText('Про GIL')).toBeInTheDocument();
    expect(favorited).toBe(true);
    expect(urls.some((u) => u.includes('is-completed'))).toBe(false);
  });
});
