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
import { MockInterviewPage } from './MockInterviewPage';
import { MockInterviewCard } from './CompanyQuestionsPage/MockInterviewCard';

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
const question = (id: string, n: number) => ({
  id,
  title: `Title ${n}`,
  slug: `t-${n}`,
  difficulty: 'easy',
  is_published: true,
  content: text(`Question body ${n}`),
  answers: [],
});
const mq = (id: string, position: number, source: 'company' | 'bank') => ({
  question_id: id,
  position,
  source,
  title: `Title ${position}`,
  slug: `t-${position}`,
  difficulty: 'easy',
  category: 'Python',
  topic: 'Python',
  review_id: null,
  score: null,
  main_score: null,
  follow_ups: [],
  self_mark: null,
  self_assessed: false,
  answered: false,
  revealed: false,
  seconds_spent: 0,
  overtime: false,
  gaps: [],
});
const interview = {
  id: 'm1',
  company_id: 'c1',
  company_name: 'Acme',
  grade: 'middle',
  timer_mode: 'soft',
  follow_ups: false,
  question_seconds: 360,
  total_seconds: 3600,
  extra_seconds: 0,
  started_at: '2026-12-05T10:00:00Z',
  finished_at: null,
  questions: [mq('q0', 0, 'company'), mq('q1', 1, 'bank')],
};

const wrap = (ui: React.ReactNode, path: string) =>
  render(
    <TestQueryProvider>
      <AuthContext.Provider value={auth}>
        <ThemeProvider>
          <MuiThemeProvider theme={darkTheme}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/companies/:companyId/mock/:mockId/:questionIndex" element={<MockInterviewPage />} />
                <Route path="/companies/:companyId/questions" element={ui} />
              </Routes>
            </MemoryRouter>
          </MuiThemeProvider>
        </ThemeProvider>
      </AuthContext.Provider>
    </TestQueryProvider>,
  );

describe('MockInterviewPage', () => {
  it('runs the plan from the server, syncs results without answer text and shows the report', async () => {
    const puts: [string, unknown][] = [];
    let finished = false;
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.put(`${BASE}/questions/:id/mastery`, ({ params }) => HttpResponse.json({ question_id: params.id, level: 'partial' })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/mock-interviews/m1`, () => HttpResponse.json(interview)),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json(question(String(params.id), params.id === 'q0' ? 0 : 1))),
      http.post(`${BASE}/questions/q0/ai-review`, () =>
        HttpResponse.json({
          review_id: 'r1',
          score: 4,
          summary: 'Слабовато',
          strengths: [],
          gaps: ['Нет про asyncio'],
          mistakes: [],
          improved_answer: 'Лучше так',
          follow_up: null,
          model: 'm',
          used_today: 1,
          daily_limit: 30,
        }),
      ),
      http.put(`${BASE}/mock-interviews/m1/questions/:qid`, async ({ params, request }) => {
        puts.push([String(params.qid), await request.json()]);
        return HttpResponse.json(mq(String(params.qid), 0, 'company'));
      }),
      http.post(`${BASE}/mock-interviews/m1/finish`, () => {
        finished = true;
        const done = { ...interview, finished_at: '2026-12-05T10:20:00Z' };
        return HttpResponse.json({
          interview: done,
          verdict: 'fail',
          pass_score: 7,
          average: 2,
          answered: 1,
          scored: 1,
          self_assessed: 0,
          duration_seconds: 300,
          time_limit_seconds: 3600,
          overtime_questions: 0,
          company_count: 1,
          bank_count: 1,
          weak_topics: [{ topic: 'Python', average: 2, count: 2 }],
          strong_topics: [],
          to_repeat: [{ ...mq('q0', 0, 'company'), score: 4, gaps: ['Нет про asyncio'] }, mq('q1', 1, 'bank')],
        });
      }),
    );
    wrap(<div />, '/companies/c1/mock/m1/0');
    expect(await screen.findByText('Question body 0')).toBeInTheDocument();
    expect(screen.getByRole('timer', { name: /^Вопрос: / })).toBeInTheDocument();
    expect(screen.getByRole('timer', { name: /^Всего: / })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: 'Потоки и GIL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));
    expect(await screen.findByText('Нет про asyncio')).toBeInTheDocument();
    // итог уходит на сервер с id проверки, текста ответа в нём нет
    await waitFor(() => expect(puts.find(([id]) => id === 'q0')).toBeDefined(), { timeout: 3000 });
    const sent = puts.find(([id]) => id === 'q0')![1] as Record<string, unknown>;
    expect(sent).toMatchObject({ review_id: 'r1', answered: true, gaps: ['Нет про asyncio'] });
    expect(JSON.stringify(sent)).not.toContain('Потоки и GIL');

    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(await screen.findByText('Question body 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Завершить' }));
    expect(await screen.findByText(/Пока не прошли бы на Middle/)).toBeInTheDocument();
    expect(finished).toBe(true);
    expect(screen.getByRole('list', { name: 'Что повторить' })).toHaveTextContent('похожий вопрос');
    expect(screen.getByRole('link', { name: 'Title 0' })).toHaveAttribute('href', '/questions/t-0');
  }, 15_000);
});

describe('MockInterviewPage after finish', () => {
  it('has no timer, does not sync and points to the report', async () => {
    const puts: string[] = [];
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/mock-interviews/m1`, () => HttpResponse.json({ ...interview, finished_at: '2026-12-05T10:20:00Z' })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json(question(String(params.id), 0))),
      http.put(`${BASE}/mock-interviews/m1/questions/:qid`, ({ params }) => {
        puts.push(String(params.qid));
        return HttpResponse.json({}, { status: 409 });
      }),
    );
    wrap(<div />, '/companies/c1/mock/m1/0');
    expect(await screen.findByText(/Собеседование завершено/)).toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: 'ещё раз' } });
    await new Promise((r) => setTimeout(r, 1800));
    expect(puts).toEqual([]);
  });
});

describe('MockInterviewCard', () => {
  it('shows the composition for the grade, warns about AI checks and starts an interview', async () => {
    const created: unknown[] = [];
    server.use(
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 27 })),
      http.get(`${BASE}/companies/c1/mock-interviews`, () =>
        HttpResponse.json([{ id: 'old', grade: 'junior', started_at: '2026-12-01T10:00:00Z', finished_at: '2026-12-01T10:40:00Z', total: 6, answered: 6, average: 7.5, verdict: 'pass' }]),
      ),
      http.get(`${BASE}/companies/c1/mock-interviews/preview`, ({ request }) => {
        const grade = new URL(request.url).searchParams.get('grade');
        const senior = grade === 'senior';
        return HttpResponse.json({
          preset: { grade, questions: 7, minutes: senior ? 75 : 60, question_minutes: senior ? 8 : 6, pass_score: senior ? 7.5 : 7 },
          total: 7,
          company_count: 5,
          bank_count: 2,
          behavioral: true,
          company_questions_total: 5,
        });
      }),
      http.post(`${BASE}/companies/c1/mock-interviews`, async ({ request }) => {
        created.push(await request.json());
        return HttpResponse.json(interview, { status: 201 });
      }),
      http.get(`${BASE}/mock-interviews/m1`, () => HttpResponse.json(interview)),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json(question(String(params.id), 0))),
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
    );
    wrap(<MockInterviewCard companyId="c1" companyName="Acme" />, '/companies/c1/questions');
    expect(await screen.findByText(/7 вопросов за 60 мин/)).toHaveTextContent('2 — похожие из общего банка');
    expect(screen.getByText(/ИИ-проверок на сегодня осталось 3/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Отчёт' })).toHaveAttribute('href', '/companies/c1/mock/old/results');

    fireEvent.click(screen.getByRole('button', { name: 'Senior' }));
    expect(await screen.findByText(/7 вопросов за 75 мин/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Начать на Senior' }));
    await waitFor(() => expect(created).toEqual([{ grade: 'senior', timer_mode: 'soft', follow_ups: true }]));
    expect(await screen.findByText('Question body 0')).toBeInTheDocument();
  });
});
