import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderRoutes } from '../test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: false, is_active: true };
const q = (id: string, title: string) => ({ id, title, slug: id, difficulty: 'easy', category_id: 'c1', category: { id: 'c1', name: 'Python' } });

describe('CompanyQuestionsPage', () => {
  it('loads company questions in one request and takes completion from /me/progress', async () => {
    const urls: string[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: ['a'], favorite_ids: [] })),
      http.get(`${BASE}/companies/co1`, () => HttpResponse.json({ id: 'co1', name: 'Acme', slug: 'acme', description: 'd', is_active: true })),
      http.get(`${BASE}/companies/co1/questions`, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({ items: [q('a', 'Первый'), q('b', 'Второй')], total: 2 });
      }),
      http.get(`${BASE}/*`, ({ request }) => { urls.push(request.url); return HttpResponse.json({ items: [], total: 0 }); }),
    );
    renderRoutes('/companies/co1/questions');
    expect(await screen.findByText('Первый')).toBeInTheDocument();
    expect(await screen.findByText('1 из 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Снять отметку «Выполнено»' })).toHaveAttribute('aria-pressed', 'true');
    expect(urls.filter((u) => u.includes('is-completed'))).toEqual([]);
    expect(urls.filter((u) => u.includes('limit=1000'))).toEqual([]);
    expect(urls.filter((u) => u.includes('/companies/co1/questions'))).toHaveLength(1);
  });
});
