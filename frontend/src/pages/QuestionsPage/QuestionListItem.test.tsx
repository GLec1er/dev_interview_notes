import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import { TestQueryProvider } from '../../test/TestQueryProvider';
import { keys } from '../../queries/keys';
import type { Question } from '../../types';
import { QuestionListItem } from './QuestionListItem';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const question = {
  id: 'q1',
  slug: 'what-is-gil',
  title: 'Что такое GIL',
  difficulty: 'easy',
  companies: [],
} as unknown as Question;

const renderItem = (client: QueryClient) =>
  render(
    <TestQueryProvider client={client}>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AuthProvider>
            <MemoryRouter>
              <QuestionListItem question={question} categoryName="Python" />
            </MemoryRouter>
          </AuthProvider>
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

const statusButton = (level: string) => screen.getByRole('button', { name: `Степень знания: ${level}. Изменить` });

const pick = async (from: string, to: string) => {
  fireEvent.click(statusButton(from));
  fireEvent.click(await screen.findByRole('menuitem', { name: new RegExp(`^${to}`) }));
};

describe('QuestionListItem mastery', () => {
  it('sets the level optimistically and sends requests of one question strictly in order', async () => {
    const levels = new Map<string, string>();
    const calls: (string | null)[] = [];
    // первый PUT отвечает только когда тест его отпустит: оптимистичное состояние проверяется во время запроса
    let releaseFirst: () => void = () => {};
    const gate = new Promise<void>((r) => {
      releaseFirst = r;
    });
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/progress`, () =>
        HttpResponse.json({
          completed_ids: [...levels].filter(([, l]) => l === 'passed').map(([id]) => id),
          partial_ids: [...levels].filter(([, l]) => l === 'partial').map(([id]) => id),
          failed_ids: [],
          favorite_ids: [],
        }),
      ),
      http.put(`${BASE}/questions/q1/mastery`, async ({ request }) => {
        const { level } = (await request.json()) as { level: string | null };
        calls.push(level);
        if (calls.length === 1) await gate;
        if (level) levels.set('q1', level);
        else levels.delete('q1');
        return HttpResponse.json({ question_id: 'q1', level });
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderItem(client);
    await waitFor(() => expect(statusButton('Не отмечен')).toBeEnabled());

    await pick('Не отмечен', 'Частично');
    // уровень виден до ответа сервера
    await waitFor(() => expect(statusButton('Частично')).toBeInTheDocument());
    expect(levels.size).toBe(0);

    await pick('Частично', 'Прошёл');
    await waitFor(() => expect(statusButton('Прошёл')).toBeInTheDocument());
    releaseFirst();

    await waitFor(() => expect(calls).toEqual(['partial', 'passed']));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await waitFor(() => expect(client.getQueryState(keys.progress)?.isInvalidated).toBe(false));
    expect(client.getQueryData(keys.progress)).toMatchObject({ completed_ids: ['q1'], partial_ids: [] });
    expect(statusButton('Прошёл')).toBeInTheDocument();
  });

  it('clears the mark with level null', async () => {
    const calls: (string | null)[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/progress`, () =>
        HttpResponse.json({ completed_ids: [], partial_ids: [], failed_ids: calls.length ? [] : ['q1'], favorite_ids: [] }),
      ),
      http.put(`${BASE}/questions/q1/mastery`, async ({ request }) => {
        const { level } = (await request.json()) as { level: string | null };
        calls.push(level);
        return HttpResponse.json({ question_id: 'q1', level });
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderItem(client);
    await waitFor(() => expect(statusButton('Не прошёл')).toBeEnabled());

    await pick('Не прошёл', 'Снять отметку');
    await waitFor(() => expect(calls).toEqual([null]));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(statusButton('Не отмечен')).toBeInTheDocument();
  });

  it('shows the note badge with the note text', async () => {
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/notes`, () => HttpResponse.json({ items: [{ question_id: 'q1', text: 'путаю с GIL в Ruby', updated_at: null }] })),
    );
    renderItem(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
    expect(await screen.findByLabelText('Моя заметка: путаю с GIL в Ruby')).toBeInTheDocument();
  });
});
