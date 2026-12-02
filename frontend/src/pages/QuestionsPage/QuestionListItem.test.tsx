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

describe('QuestionListItem completion toggle', () => {
  it('updates optimistically on a double click and settles on the right final state', async () => {
    const server_completed = new Set<string>();
    const calls: string[] = [];
    // POST answers only when the test releases it, so the optimistic state is checked while the request is in flight
    let releasePost: () => void = () => {};
    const postGate = new Promise<void>((r) => {
      releasePost = r;
    });
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/progress`, () =>
        HttpResponse.json({ completed_ids: [...server_completed], favorite_ids: [] }),
      ),
      http.post(`${BASE}/questions/q1/complete`, async () => {
        calls.push('POST');
        await postGate;
        server_completed.add('q1');
        return HttpResponse.json({ success: true });
      }),
      http.delete(`${BASE}/questions/q1/complete`, async () => {
        calls.push('DELETE');
        await new Promise((r) => setTimeout(r, 30));
        server_completed.delete('q1');
        return HttpResponse.json({ success: true });
      }),
    );

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

    const button = await screen.findByRole('button', { name: 'Отметить выполненным' });
    await waitFor(() => expect(button).toBeEnabled());

    fireEvent.click(button);
    // оптимистичное состояние появляется до ответа сервера
    await waitFor(() => expect(screen.getByRole('button', { name: 'Снять отметку о выполнении' })).toHaveAttribute('aria-pressed', 'true'));
    expect(server_completed.has('q1')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Снять отметку о выполнении' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Отметить выполненным' })).toHaveAttribute('aria-pressed', 'false'));
    releasePost();

    await waitFor(() => expect(calls).toEqual(['POST', 'DELETE']));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    await waitFor(() => expect(client.getQueryState(keys.progress)?.isInvalidated).toBe(false));
    // после синхронизации с сервером состояние осталось «не выполнено»
    expect(client.getQueryData(keys.progress)).toEqual({ completed_ids: [], favorite_ids: [] });
    expect(screen.getByRole('button', { name: 'Отметить выполненным' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('two synchronous clicks send POST then DELETE (never the same verb twice) and tolerate a 404 on DELETE', async () => {
    const calls: string[] = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: 'u1', email: 'a@b.c' })),
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.post(`${BASE}/questions/q1/complete`, async () => {
        calls.push('POST');
        await new Promise((r) => setTimeout(r, 30));
        return HttpResponse.json({ success: true });
      }),
      // сервер, у которого DELETE на не выставленную отметку отвечает 404
      http.delete(`${BASE}/questions/q1/complete`, () => {
        calls.push('DELETE');
        return HttpResponse.json({ detail: 'not found' }, { status: 404 });
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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
    const button = await screen.findByRole('button', { name: 'Отметить выполненным' });
    await waitFor(() => expect(button).toBeEnabled());
    await waitFor(() => expect(client.getQueryData(keys.progress)).toBeDefined());

    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(calls).toEqual(['POST', 'DELETE']));
    await waitFor(() => expect(client.isMutating()).toBe(0));
    expect(client.getQueryData(keys.progress)).toEqual({ completed_ids: [], favorite_ids: [] });
  });
});
