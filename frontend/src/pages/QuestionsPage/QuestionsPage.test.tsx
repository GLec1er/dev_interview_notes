import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: false, is_active: true };
const question = (i: number) => ({
  id: `q${i}`, slug: `q-${i}`, title: `Question ${i}`, difficulty: 'hard', is_published: true, category_id: null, category: null,
  companies: [], is_completed: false,
});

describe('QuestionsPage URL state', () => {
  it('sends URL params to the API and drops page when a filter changes', async () => {
    const calls: URLSearchParams[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/questions/`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        calls.push(params);
        return HttpResponse.json({ items: [question(11)], total: 40, facets: { difficulty: { easy: 0, medium: 0, hard: 40 } } });
      }),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [], total: 0 })),
    );
    const { router } = renderRoutes('/questions?difficulty=hard&page=2');

    // заголовок есть и в строке списка, и в карточке «Продолжить»
    await screen.findAllByRole('link', { name: 'Question 11' });
    const first = calls.find((p) => p.get('page_number') === '2');
    expect(first?.get('difficulty')).toBe('hard');
    expect(first?.get('limit')).toBe('10');

    fireEvent.click(await screen.findByRole('button', { name: /^Знаю/ }));

    await waitFor(() => expect(router.state.location.search).toBe('?difficulty=hard&status=done'));
    await waitFor(() =>
      expect(calls.some((p) => p.get('page_number') === '1' && p.get('progress') === 'passed' && p.get('difficulty') === 'hard')).toBe(true),
    );

    // активный фильтр виден чипом и снимается одним кликом
    fireEvent.click(screen.getByRole('button', { name: 'Убрать фильтр: Сложный' }));
    await waitFor(() => expect(router.state.location.search).toBe('?status=done'));
  });
});
