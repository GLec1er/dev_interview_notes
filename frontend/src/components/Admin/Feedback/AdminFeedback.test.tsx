import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import { TestQueryProvider } from '../../../test/TestQueryProvider';
import { AdminFeedback } from './index';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const entry = (id: string, read: boolean, extra = {}) => ({
  id,
  created_at: new Date().toISOString(),
  user_id: 'u1',
  user_email: 'anna@test.dev',
  user_name: 'Анна Смирнова',
  feedback_type: 'bug',
  subject: `Тема ${id}`,
  message: 'Кнопка не нажимается',
  sent_at: null,
  read_at: read ? new Date().toISOString() : null,
  ...extra,
});

const renderFeedback = () =>
  render(
    <TestQueryProvider>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AdminFeedback />
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

describe('AdminFeedback', () => {
  it('renders feedback and marks an unread item as read', async () => {
    const read = new Set<string>();
    const posts: string[] = [];
    server.use(
      http.get(`${BASE}/admin/feedback`, () =>
        HttpResponse.json({ items: [entry('f1', read.has('f1')), entry('f2', true, { feedback_type: 'weird', sent_at: new Date().toISOString() })], total: 2 }),
      ),
      http.post(`${BASE}/admin/feedback/:id/read`, ({ params }) => {
        posts.push(String(params.id));
        read.add(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderFeedback();

    expect(await screen.findByText('Тема f1')).toBeInTheDocument();
    expect(screen.getByText('Ошибка')).toBeInTheDocument();
    expect(screen.getByText('weird')).toBeInTheDocument(); // неизвестный тип — как есть
    expect(screen.getAllByText('не отправлено на почту')).toHaveLength(1);
    expect(screen.getByText('2 отзыва')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Прочитано' }));
    await waitFor(() => expect(posts).toEqual(['f1']));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Прочитано' })).not.toBeInTheDocument());
  });

  it('requests only unread items when the toggle is on', async () => {
    const seen: (string | null)[] = [];
    server.use(
      http.get(`${BASE}/admin/feedback`, ({ request }) => {
        const unread = new URL(request.url).searchParams.get('unread');
        seen.push(unread);
        return HttpResponse.json({ items: unread ? [] : [entry('f1', true)], total: unread ? 0 : 1 });
      }),
    );
    renderFeedback();
    expect(await screen.findByText('Тема f1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Только непрочитанные' }));
    expect(await screen.findByText('Все отзывы прочитаны')).toBeInTheDocument();
    expect(seen).toContain('true');
  });
});
