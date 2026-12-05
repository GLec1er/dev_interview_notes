import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import { TestQueryProvider } from '../../../test/TestQueryProvider';
import { AdminActivity } from './index';
import { describeActivity, formatRelative } from './format';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const now = new Date().toISOString();
const item = (kind: string, title: string | null, detail: string | null, i = 0) => ({
  at: now,
  kind,
  user_id: `u${i}`,
  user_email: `user${i}@test.dev`,
  user_name: `Иван ${i}`,
  title,
  detail,
});

const requests: URLSearchParams[] = [];
const stub = (hasMore = false) =>
  server.use(
    http.get(`${BASE}/admin/activity`, ({ request }) => {
      const sp = new URL(request.url).searchParams;
      requests.push(sp);
      const offset = Number(sp.get('offset') ?? 0);
      if (offset > 0) return HttpResponse.json({ items: [item('favorite', 'Что такое GIL?', null, 9)], has_more: false });
      return HttpResponse.json({
        items: [
          item('attempt', 'Что такое индекс?', 'partial:1', 1),
          item('ai_review', 'Что такое индекс?', 'answer:completed:7', 2),
          item('mock_interview', 'Яндекс', 'middle:2026-12-05 10:00', 3),
          item('payment', 'pro', 'succeeded:99000:RUB', 4),
        ],
        has_more: hasMore,
      });
    }),
  );

const renderActivity = (props: Parameters<typeof AdminActivity>[0] = {}) =>
  render(
    <TestQueryProvider>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AdminActivity {...props} />
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

describe('describeActivity', () => {
  it('decodes compact detail encodings', () => {
    expect(describeActivity({ kind: 'attempt', title: 'Q', detail: 'passed:0' }).detail).toBe('Знаю');
    expect(describeActivity({ kind: 'attempt', title: 'Q', detail: 'failed:2' }).detail).toBe('Не знаю · +2 подсказки');
    expect(describeActivity({ kind: 'ai_review', title: 'Q', detail: 'answer:failed:' }).detail).toBe('ИИ: ошибка');
    expect(describeActivity({ kind: 'mock_interview', title: 'X', detail: 'senior:' }).detail).toBe('Собеседование senior · не завершено');
    expect(describeActivity({ kind: 'login_success', title: '1.2.3.4', detail: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/120' })).toEqual({
      title: 'IP 1.2.3.4',
      detail: 'Chrome, macOS',
    });
  });

  it('formats relative time', () => {
    const t = Date.now();
    expect(formatRelative(new Date(t - 5 * 60_000).toISOString(), t)).toBe('5 мин назад');
    expect(formatRelative(new Date(t - 10_000).toISOString(), t)).toBe('только что');
  });
});

describe('AdminActivity', () => {
  it('renders decoded rows, filters by kind and loads more', async () => {
    requests.length = 0;
    stub(true);
    const onOpenUser = vi.fn();
    renderActivity({ onOpenUser });

    expect(await screen.findByText('Частично · +1 подсказка')).toBeInTheDocument();
    expect(screen.getByText('ИИ: 7/10')).toBeInTheDocument();
    expect(screen.getByText('Собеседование middle · завершено')).toBeInTheDocument();
    expect(screen.getByText(/Платёж 990.*· оплачен/)).toBeInTheDocument();
    expect(requests[0].get('since')).toBeTruthy(); // по умолчанию 7 дней

    fireEvent.click(screen.getByRole('button', { name: 'Иван 1' }));
    expect(onOpenUser).toHaveBeenCalledWith('u1');

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    expect(await screen.findByText('Что такое GIL?')).toBeInTheDocument();
    expect(requests.some((r) => r.get('offset') === '50')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'ИИ-проверка' }));
    await waitFor(() => expect(requests.some((r) => r.getAll('kind').includes('ai_review'))).toBe(true));
  });

  it('passes the user filter and shows a removable chip', async () => {
    requests.length = 0;
    stub();
    const onClearUser = vi.fn();
    renderActivity({ userId: 'u42', userLabel: 'u42@test.dev', onClearUser });
    expect(await screen.findByText('Пользователь: u42@test.dev')).toBeInTheDocument();
    expect(requests[0].get('user_id')).toBe('u42');
    fireEvent.click(screen.getByTestId('CancelIcon'));
    expect(onClearUser).toHaveBeenCalled();
  });
});
