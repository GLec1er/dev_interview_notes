import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import { TestQueryProvider } from '../../../test/TestQueryProvider';
import { AdminQuestions } from './index';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

// Лёгкий элемент списка: без content и ответов.
const listItem = { id: 'q1', title: 'Light question', slug: 'light', difficulty: 'easy', is_published: false, category_id: 'cat1', created_at: '', updated_at: '' };
const full = { ...listItem, content: [{ type: 'paragraph', data: { text: 'Full body' } }], companies: [] };

const stubCommon = () =>
  server.use(
    http.get(`${BASE}/questions/`, () => HttpResponse.json({ items: [listItem], total: 1 })),
    http.get(`${BASE}/categories/`, () => HttpResponse.json({ items: [{ id: 'cat1', name: 'Cat' }], total: 1 })),
    http.get(`${BASE}/companies/`, () => HttpResponse.json({ items: [], total: 0 })),
    http.get(`${BASE}/users/`, () => HttpResponse.json({ items: [], total: 0 })),
  );

const renderAdmin = () =>
  render(
    <TestQueryProvider>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AdminQuestions />
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

describe('AdminQuestions', () => {
  it('shows an error with retry instead of falling back to list content, then loads the full question', async () => {
    stubCommon();
    let fail = true;
    server.use(
      http.get(`${BASE}/questions/q1`, () => (fail ? HttpResponse.json({ detail: 'boom' }, { status: 500 }) : HttpResponse.json(full))),
    );
    renderAdmin();
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }));

    expect(await screen.findByText('Не удалось загрузить вопрос.')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Light question')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeDisabled();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByDisplayValue('Light question')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить' })).toBeEnabled();
  });

  it('publish toggle sends only is_published (no content) and refreshes the list', async () => {
    stubCommon();
    let body: Record<string, unknown> | null = null;
    server.use(
      http.put(`${BASE}/questions/q1`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...listItem, is_published: true });
      }),
    );
    renderAdmin();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Опубликовать' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toEqual({ is_published: true, category_id: 'cat1' });
    expect(body).not.toHaveProperty('content');
  });
});
