import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import { TestQueryProvider } from '../../../test/TestQueryProvider';
import { AdminUsers } from './index';

vi.mock('../../../context/auth-context', () => ({ useAuth: () => ({ user: { id: 'u0' } }) }));

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const TOTAL = 130;
const makeUser = (i: number) => ({
  id: `u${i}`,
  email: `user${i}@test.dev`,
  first_name: `First${i}`,
  last_name: 'Last',
  role: i === 0 ? 'admin' : 'user',
  is_admin: i === 0,
  is_active: true,
  email_verified: true,
});

const requests: URLSearchParams[] = [];
const stubUsers = () =>
  server.use(
    http.get(`${BASE}/users/`, ({ request }) => {
      const sp = new URL(request.url).searchParams;
      requests.push(sp);
      const limit = Number(sp.get('limit') ?? 1000);
      const pageNo = Number(sp.get('page_number') ?? 1);
      const q = sp.get('q')?.toLowerCase();
      const all = Array.from({ length: TOTAL }, (_, i) => makeUser(i)).filter((u) => !q || u.email.includes(q));
      return HttpResponse.json({ items: all.slice((pageNo - 1) * limit, pageNo * limit), total: all.length });
    }),
  );

const renderAdmin = () =>
  render(
    <TestQueryProvider>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AdminUsers />
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

describe('AdminUsers', () => {
  it('requests page_number/limit/q from the server and reaches users beyond the first 100', async () => {
    requests.length = 0;
    stubUsers();
    renderAdmin();

    expect(await screen.findByText('First1 Last')).toBeInTheDocument();
    expect(screen.getByText(`${TOTAL} пользователей`)).toBeInTheDocument();
    expect(requests[0].get('limit')).toBe('10');
    expect(requests[0].get('page_number')).toBe('1');

    // Страница размером 100 + вторая страница: пользователь №110 доступен.
    // последний combobox — «Строк на странице» (до него — сортировка)
    fireEvent.mouseDown(screen.getAllByRole('combobox').at(-1)!);
    fireEvent.click(await screen.findByRole('option', { name: '100' }));
    await waitFor(() => expect(requests.some((r) => r.get('limit') === '100' && r.get('page_number') === '1')).toBe(true));
    fireEvent.click(await screen.findByRole('button', { name: 'Следующая страница' }));
    expect(await screen.findByText('First110 Last')).toBeInTheDocument();
    expect(requests.some((r) => r.get('limit') === '100' && r.get('page_number') === '2')).toBe(true);

    // Поиск уходит на сервер (q) и сбрасывает страницу на 1.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'user125' } });
    await waitFor(() => expect(requests.some((r) => r.get('q') === 'user125')).toBe(true));
    await waitFor(() => expect(screen.queryByText('First110 Last')).not.toBeInTheDocument());
    expect(screen.getByText('First125 Last')).toBeInTheDocument();
    const last = requests[requests.length - 1];
    expect(last.get('q')).toBe('user125');
    expect(last.get('page_number')).toBe('1');
    expect(screen.queryByText('First110 Last')).not.toBeInTheDocument();
  });

  it('hides delete and block controls on the current user row only', async () => {
    stubUsers();
    renderAdmin();
    await screen.findByText('First1 Last');
    // 10 строк на странице, у собственной (u0) нет «Удалить» и переключателя статуса.
    expect(screen.getAllByRole('button', { name: 'Удалить' })).toHaveLength(9);
    expect(screen.queryByRole('checkbox', { name: 'Статус пользователя user0@test.dev' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Статус пользователя user1@test.dev' })).toBeInTheDocument();
  });
});
