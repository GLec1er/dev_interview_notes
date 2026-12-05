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

const user = {
  id: 'u1',
  email: 'a@b.c',
  first_name: 'A',
  last_name: 'B',
  is_admin: false,
  is_active: true,
};
const q = (id: string, title: string, difficulty = 'easy') => ({
  id,
  title,
  slug: id,
  difficulty,
  category_id: 'c1',
  category: { id: 'c1', name: 'Python' },
});

const mockHandlers = [
  http.get(`${BASE}/companies/co1/mock-interviews/preview`, () =>
    HttpResponse.json({
      preset: { grade: 'middle', questions: 7, minutes: 60, question_minutes: 6, pass_score: 7 },
      total: 3,
      company_count: 3,
      bank_count: 0,
      behavioral: false,
      company_questions_total: 3,
    }),
  ),
  http.get(`${BASE}/companies/co1/mock-interviews`, () => HttpResponse.json([])),
  http.get(`${BASE}/me/ai-review/status`, () =>
    HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 0 }),
  ),
];

describe('CompanyQuestionsPage', () => {
  it('loads company questions in one request and takes completion from /me/progress', async () => {
    const urls: string[] = [];
    server.use(
      ...mockHandlers,
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/progress`, () =>
        HttpResponse.json({ completed_ids: ['a'], favorite_ids: [] }),
      ),
      http.get(`${BASE}/companies/co1`, () =>
        HttpResponse.json({
          id: 'co1',
          name: 'Acme',
          slug: 'acme',
          description: 'd',
          is_active: true,
        }),
      ),
      http.get(`${BASE}/companies/co1/questions`, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({ items: [q('a', 'Первый'), q('b', 'Второй')], total: 2 });
      }),
      http.get(`${BASE}/*`, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json({ items: [], total: 0 });
      }),
    );
    renderRoutes('/companies/co1/questions');
    expect(await screen.findByText('Первый')).toBeInTheDocument();
    expect(await screen.findByText('1 из 2')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Собеседование как в компании' })).toHaveTextContent(
      '3 вопроса за 60 мин',
    );
    expect(
      screen.getByRole('button', { name: 'Степень знания: Прошёл. Изменить' }),
    ).toBeInTheDocument();
    expect(urls.filter((u) => u.includes('is-completed'))).toEqual([]);
    expect(urls.filter((u) => u.includes('limit=1000'))).toEqual([]);
    expect(urls.filter((u) => u.includes('/companies/co1/questions'))).toHaveLength(1);
  });

  it('breaks progress down by level, filters from the legend and resumes the saved interview', async () => {
    window.localStorage.setItem(
      'interview:v1:co1',
      JSON.stringify({
        v: 1,
        ids: ['b', 'c'],
        startedAt: Date.now(),
        options: { count: 2, order: 'random', difficulty: '', onlyNew: false },
        results: { b: { answer: 'x', review: { score: 4 } } },
      }),
    );
    server.use(
      ...mockHandlers,
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(user)),
      http.get(`${BASE}/me/progress`, () =>
        HttpResponse.json({
          completed_ids: ['a'],
          partial_ids: [],
          failed_ids: ['b'],
          favorite_ids: ['c'],
        }),
      ),
      http.get(`${BASE}/companies/co1`, () =>
        HttpResponse.json({
          id: 'co1',
          name: 'Acme',
          slug: 'acme',
          description: 'd',
          is_active: true,
        }),
      ),
      http.get(`${BASE}/companies/co1/questions`, () =>
        HttpResponse.json({
          items: [q('a', 'Первый'), q('b', 'Второй', 'hard'), q('c', 'Третий', 'hard')],
          total: 3,
        }),
      ),
      http.get(`${BASE}/*`, () => HttpResponse.json({ items: [], total: 0 })),
    );
    const { router } = renderRoutes('/companies/co1/questions');
    expect(await screen.findByText('Незавершённое собеседование')).toBeInTheDocument();
    expect(screen.getByText('отвечено 1 из 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Оценка 4 из 10')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Слабые · 1/ })).toBeInTheDocument();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Не прошёл: 1. Показать только их' }),
    );
    await waitFor(() => expect(screen.queryByText('Первый')).not.toBeInTheDocument());
    expect(screen.getByText('Второй')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=failed');

    fireEvent.click(screen.getByRole('button', { name: 'Продолжить' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/companies/co1/interview/1'));
    window.localStorage.clear();
  });
});
