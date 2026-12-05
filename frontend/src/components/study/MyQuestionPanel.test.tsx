import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import { TestQueryProvider } from '../../test/TestQueryProvider';
import { MyQuestionPanel } from './MyQuestionPanel';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const renderPanel = () =>
  render(
    <TestQueryProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AuthProvider>
            <MyQuestionPanel questionId="q1" />
          </AuthProvider>
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

describe('MyQuestionPanel', () => {
  it('adds a note and saves it when the field loses focus', async () => {
    const saved: string[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/notes`, () => HttpResponse.json({ items: [] })),
      http.get(`${BASE}/questions/q1/history`, () => HttpResponse.json({ items: [] })),
      http.put(`${BASE}/questions/q1/note`, async ({ request }) => {
        const { text } = (await request.json()) as { text: string };
        saved.push(text);
        return HttpResponse.json({ question_id: 'q1', text: text.trim(), updated_at: '2026-12-05T10:00:00Z' });
      }),
    );
    renderPanel();
    const add = await screen.findByRole('button', { name: 'Добавить заметку' });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);

    const field = screen.getByLabelText('Моя заметка');
    fireEvent.change(field, { target: { value: 'путаю с asyncio' } });
    fireEvent.blur(field);
    await waitFor(() => expect(saved).toEqual(['путаю с asyncio']));

    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(await screen.findByText('путаю с asyncio')).toBeInTheDocument();
    // закрытие без изменений не шлёт запрос повторно
    expect(saved).toHaveLength(1);
  });

  it('shows the grade history with AI scores', async () => {
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/notes`, () => HttpResponse.json({ items: [{ question_id: 'q1', text: 'спросили в X', updated_at: null }] })),
      http.get(`${BASE}/questions/q1/history`, () =>
        HttpResponse.json({
          items: [
            { level: 'failed', created_at: '2026-12-02T09:00:00Z', ai_score: null },
            { level: 'partial', created_at: '2026-12-03T09:00:00Z', ai_score: 6 },
            { level: 'passed', created_at: '2026-12-05T09:00:00Z', ai_score: 8 },
          ],
        }),
      ),
    );
    renderPanel();
    expect(await screen.findByText('Пробовал 3 раза')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Пробовал 3 раза: не прошёл → частично → прошёл' })).toBeInTheDocument();
    expect(screen.getByText('Растёт')).toBeInTheDocument();
    expect(screen.getByLabelText('Оценка 8 из 10')).toBeInTheDocument();
    expect(screen.getByLabelText('Оценка 6 из 10')).toBeInTheDocument();
    expect(screen.getByText('спросили в X')).toBeInTheDocument();
  });
});
