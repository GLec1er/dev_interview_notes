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

const listItem = { id: 'q1', title: 'Light question', slug: 'light', difficulty: 'easy', is_published: false, category_id: 'cat1', created_at: '', updated_at: '' };
const full = {
  ...listItem,
  content: [],
  companies: [{ id: 'c1', name: 'Alpha', slug: 'alpha' }],
};
const company148 = { id: 'c148', name: 'Company 148', slug: 'company-148', level: '', is_active: true, created_at: '', updated_at: '' };

describe('Question form company autocomplete', () => {
  it('searches companies on the server by q and saves ids including a company outside the first page', async () => {
    const companyQs: Array<string | null> = [];
    let body: Record<string, unknown> | null = null;
    server.use(
      http.get(`${BASE}/questions/`, () => HttpResponse.json({ items: [listItem], total: 1 })),
      http.get(`${BASE}/questions/q1`, () => HttpResponse.json(full)),
      http.get(`${BASE}/categories/`, () => HttpResponse.json({ items: [{ id: 'cat1', name: 'Cat' }], total: 1 })),
      http.get(`${BASE}/users/`, () => HttpResponse.json({ items: [], total: 0 })),
      http.get(`${BASE}/companies/`, ({ request }) => {
        const sp = new URL(request.url).searchParams;
        companyQs.push(sp.get('q'));
        expect(sp.get('limit')).toBe('20');
        return HttpResponse.json({ items: sp.get('q') === '148' ? [company148] : [], total: 1 });
      }),
      http.put(`${BASE}/questions/q1`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(full);
      }),
    );
    render(
      <TestQueryProvider>
        <ThemeProvider>
          <MuiThemeProvider theme={darkTheme}>
            <AdminQuestions />
          </MuiThemeProvider>
        </ThemeProvider>
      </TestQueryProvider>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }));
    // Уже привязанная компания показана чипом (имя берётся из полного вопроса).
    expect(await screen.findByText('Alpha')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: /Компании/ }), { target: { value: '148' } });
    fireEvent.click(await screen.findByRole('option', { name: 'Company 148' }));
    await waitFor(() => expect(companyQs).toContain('148'));

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body!.company_ids).toEqual(['c1', 'c148']);
  });
});
