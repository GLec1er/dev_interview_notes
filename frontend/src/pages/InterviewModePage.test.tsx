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
afterEach(() => server.resetHandlers());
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
    fireEvent.click(screen.getByRole('button', { name: 'Показать ответ' }));
    expect(await screen.findByText('Answer for q0')).toBeInTheDocument();
    // следующая карточка прогрета заранее
    await waitFor(() => expect(detailCalls).toContain('q1'));
  });

  it('resumes from the first unfinished question when the index is not numeric', async () => {
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: ['q0', 'q1'], favorite_ids: [] })),
      http.get(`${BASE}/companies/c1/questions`, () =>
        HttpResponse.json({ items: [light('q0', 0), light('q1', 1), light('q2', 2)], total: 3 }),
      ),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
    );
    renderPage('/companies/c1/interview/start');
    expect(await screen.findByText('Question body 2')).toBeInTheDocument();
  });
});
