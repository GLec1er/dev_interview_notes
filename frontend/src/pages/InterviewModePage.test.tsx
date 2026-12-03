import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthContext } from '../context/auth-context';
import type { AuthContextType } from '../context/auth-context';
import { ThemeProvider } from '../context/ThemeContext';
import { darkTheme } from '../theme/muiTheme';
import { TestQueryProvider } from '../test/TestQueryProvider';
import { InterviewModePage } from './InterviewModePage';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  window.localStorage.clear();
});
afterAll(() => server.close());

const auth = { isAuthenticated: true, isLoading: false, user: { id: 'u' } } as unknown as AuthContextType;
const text = (t: string) => [{ type: 'paragraph', data: { text: t } }];
const light = (id: string, n: number, withContent = true) => ({
  id,
  title: `Title ${n}`,
  slug: `t-${n}`,
  difficulty: 'easy',
  is_published: true,
  ...(withContent ? { content: text(`Question body ${n}`) } : {}),
});

const renderPage = (path: string) =>
  render(
    <TestQueryProvider>
      <AuthContext.Provider value={auth}>
        <ThemeProvider>
          <MuiThemeProvider theme={darkTheme}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/companies/:companyId/interview/:questionIndex" element={<InterviewModePage />} />
              </Routes>
            </MemoryRouter>
          </MuiThemeProvider>
        </ThemeProvider>
      </AuthContext.Provider>
    </TestQueryProvider>,
  );

describe('InterviewModePage', () => {
  it('loads content via include=content in pages of <=100 and fetches answers lazily by id', async () => {
    const listCalls: URL[] = [];
    const detailCalls: string[] = [];
    const all = Array.from({ length: 150 }, (_, i) => light(`q${i}`, i));
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/companies/c1/questions`, ({ request }) => {
        const url = new URL(request.url);
        listCalls.push(url);
        const page = Number(url.searchParams.get('page_number'));
        const limit = Number(url.searchParams.get('limit'));
        return HttpResponse.json({ items: all.slice((page - 1) * limit, page * limit), total: all.length });
      }),
      http.get(`${BASE}/questions/:id`, ({ params }) => {
        detailCalls.push(String(params.id));
        return HttpResponse.json({ ...light(String(params.id), 0, false), answers: [{ id: 'a', question_id: String(params.id), content: text(`Answer for ${params.id}`) }] });
      }),
    );
    renderPage('/companies/c1/interview/0');

    expect(await screen.findByText('Question body 0')).toBeInTheDocument();
    expect(listCalls).toHaveLength(2);
    for (const u of listCalls) {
      expect(u.searchParams.get('include')).toBe('content');
      expect(Number(u.searchParams.get('limit'))).toBeLessThanOrEqual(100);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Показать эталон' }));
    expect(await screen.findByText('Answer for q0')).toBeInTheDocument();
    // следующая карточка прогрета заранее
    await waitFor(() => expect(detailCalls).toContain('q1'));
  });

  it('setup builds a plan from the filters and starts with the first unfinished question', async () => {
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: ['q0', 'q1'], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: false, model: null, daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/companies/c1/questions`, () =>
        HttpResponse.json({ items: [light('q0', 0), light('q1', 1), light('q2', 2), light('q3', 3)], total: 4 }),
      ),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
    );
    renderPage('/companies/c1/interview/setup');
    expect(await screen.findByText('Пробное собеседование')).toBeInTheDocument();
    expect(await screen.findByText(/ИИ-проверка не настроена/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'По списку' }));
    expect(screen.getByText('2 вопроса из 2 подходящих')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Начать' }));
    expect(await screen.findByText('Question body 2')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    // без ИИ кнопки проверки нет, самооценка доступна
    expect(screen.queryByRole('button', { name: 'Проверить с ИИ' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Не знал' }));
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(await screen.findByText('Question body 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Итоги' }));
    expect(await screen.findByText('Итоги собеседования')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить слабые (2)' })).toBeInTheDocument();
  });

  it('sends the typed answer to the AI and shows the score, gaps and follow-up', async () => {
    const posted: unknown[] = [];
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 4 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
      http.post(`${BASE}/questions/q0/ai-review`, async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({
          score: 6,
          summary: 'Основа верна',
          strengths: ['Назван GIL'],
          gaps: ['Нет про asyncio'],
          mistakes: [],
          improved_answer: 'Лучше так',
          follow_up: 'А что с multiprocessing?',
          model: 'm',
          used_today: 5,
          daily_limit: 30,
        });
      }),
    );
    renderPage('/companies/c1/interview/0');
    expect(await screen.findByText('ИИ-проверок сегодня: осталось 26 из 30')).toBeInTheDocument();
    const check = screen.getByRole('button', { name: 'Проверить с ИИ' });
    expect(check).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: '  Потоки и GIL  ' } });
    fireEvent.click(check);
    expect(await screen.findByText('Нет про asyncio')).toBeInTheDocument();
    expect(posted).toEqual([{ answer: 'Потоки и GIL' }]);
    expect(screen.getByText('А что с multiprocessing?')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Оценка 6 из 10').length).toBeGreaterThan(0);
    expect(screen.getByText('ИИ-проверок сегодня: осталось 25 из 30')).toBeInTheDocument();
    // правка ответа после проверки помечает оценку как устаревшую
    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: 'Потоки, GIL и asyncio' } });
    expect(screen.getByText(/оценка относится к прошлой версии/)).toBeInTheDocument();
  });

  it('shows the server message when the AI limit is exhausted', async () => {
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 29 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
      http.post(`${BASE}/questions/q0/ai-review`, () => HttpResponse.json({ detail: 'Лимит ИИ-проверок на сегодня исчерпан (30).', code: 'ai_limit' }, { status: 429 })),
    );
    renderPage('/companies/c1/interview/0');
    fireEvent.change(await screen.findByLabelText('Ваш ответ'), { target: { value: 'ответ' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Проверить с ИИ' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Проверить с ИИ' }));
    expect(await screen.findByText('Лимит ИИ-проверок на сегодня исчерпан (30).')).toBeInTheDocument();
  });
});
