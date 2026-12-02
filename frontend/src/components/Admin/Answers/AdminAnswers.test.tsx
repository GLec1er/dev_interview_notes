import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import { TestQueryProvider } from '../../../test/TestQueryProvider';
import { AdminAnswers } from './index';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('AdminAnswers', () => {
  it('searches questions on the server (q, limit=20) and never requests a huge page', async () => {
    const calls: URL[] = [];
    server.use(
      http.get(`${BASE}/questions/`, ({ request }) => {
        const url = new URL(request.url);
        calls.push(url);
        const q = url.searchParams.get('q');
        return HttpResponse.json({
          items: q ? [{ id: 'q9', title: 'Closures in JS', slug: 'closures', difficulty: 'easy', is_published: true }] : [],
          total: q ? 1 : 0,
        });
      }),
      http.get(`${BASE}/questions/q9/answers/`, () =>
        HttpResponse.json([{ id: 'a1', question_id: 'q9', is_published: true, content: [{ type: 'paragraph', data: { text: 'Answer text' } }] }]),
      ),
    );
    render(
      <TestQueryProvider>
        <ThemeProvider>
          <MuiThemeProvider theme={darkTheme}>
            <AdminAnswers />
          </MuiThemeProvider>
        </ThemeProvider>
      </TestQueryProvider>,
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'clos' } });
    fireEvent.click(await screen.findByText('Closures in JS'));
    expect(await screen.findByText(/Answer text/)).toBeInTheDocument();

    await waitFor(() => expect(calls.some((u) => u.searchParams.get('q') === 'clos')).toBe(true));
    for (const u of calls) expect(Number(u.searchParams.get('limit'))).toBeLessThanOrEqual(20);
  });
});
