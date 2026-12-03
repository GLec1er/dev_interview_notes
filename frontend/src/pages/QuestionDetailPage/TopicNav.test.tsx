import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { lightTheme } from '../../theme/muiTheme';
import { TestQueryProvider } from '../../test/TestQueryProvider';
import { TopicNav } from './TopicNav';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const item = (id: string, title: string, difficulty = 'easy') => ({
  id, slug: `q-${id}`, title, difficulty, is_published: true, category_id: 'c1', updated_at: '2026-01-01',
});

describe('TopicNav', () => {
  it('lists the topic in position order, marks the current and completed questions', async () => {
    let params: URLSearchParams | null = null;
    server.use(
      http.get(`${BASE}/questions/`, ({ request }) => {
        params = new URL(request.url).searchParams;
        return HttpResponse.json({ items: [item('1', 'Первый'), item('2', 'Второй', 'hard'), item('3', 'Третий')], total: 3 });
      }),
    );

    render(
      <MuiThemeProvider theme={lightTheme}>
        <TestQueryProvider>
          <MemoryRouter>
            <TopicNav category={{ id: 'c1', name: 'Python', slug: 'python' }} currentId="2" completed={new Set(['1'])} />
          </MemoryRouter>
        </TestQueryProvider>
      </MuiThemeProvider>,
    );

    const nav = await screen.findByRole('navigation', { name: 'Вопросы темы Python' });
    expect(await within(nav).findByText('Второй')).toBeInTheDocument();
    expect(params!.get('category_id')).toBe('c1');
    expect(params!.get('sort_by')).toBe('position');
    expect(params!.get('sort_dir')).toBe('asc');

    expect(within(nav).getByText('Второй').closest('a')).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByText('Первый').closest('a')).toHaveAttribute('href', '/questions/q-1');
    expect(within(nav).getByText(/пройден/)).toBeInTheDocument();
    expect(within(nav).getByText('Пройдено 1 из 3')).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Python' })).toHaveAttribute('href', '/questions?category=python');
  });
});
