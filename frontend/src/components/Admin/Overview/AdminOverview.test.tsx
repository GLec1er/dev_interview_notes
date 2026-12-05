import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import { TestQueryProvider } from '../../../test/TestQueryProvider';
import { AdminOverview } from './index';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const overview = (unreviewed: number, reviewedAt: string | null) => ({
  users_total: 1, users_active: 1, users_blocked: 0, admins: 1, admins_without_mfa: 0,
  new_users_7d: 0, new_users_30d: 0, online_now: 1, active_24h: 1, active_7d: 1,
  attempts_24h: 0, ai_reviews_24h: 0, mock_interviews_7d: 0, feedback_unread: 0,
  failed_logins_24h: 0, locked_accounts: 0, critical_events_24h: 2,
  critical_unreviewed: unreviewed, security_reviewed_at: reviewedAt,
  admin_actions_24h: 0, active_subscriptions: 0, questions_total: 0, questions_published: 0,
  series: [],
});

const event = {
  id: 'e1', created_at: new Date().toISOString(), event_type: 'origin_rejected', severity: 'critical',
  user_id: null, email: null, ip: '1.2.3.4', user_agent: 'curl/8', request_id: null,
  details: { origin: 'https://evil.example.com' },
};

describe('AdminOverview', () => {
  it('marks critical events as reviewed and hides the alert', async () => {
    let reviewedAt: string | null = null;
    let posts = 0;
    server.use(
      http.get(`${BASE}/admin/overview`, () => HttpResponse.json(overview(reviewedAt ? 0 : 2, reviewedAt))),
      http.get(`${BASE}/admin/security-events`, () => HttpResponse.json({ items: [event], total: 1 })),
      http.post(`${BASE}/admin/security-events/review`, () => {
        posts += 1;
        reviewedAt = new Date(Date.now() + 1000).toISOString();
        return HttpResponse.json({ reviewed_at: reviewedAt });
      }),
    );
    render(
      <TestQueryProvider>
        <ThemeProvider>
          <MuiThemeProvider theme={darkTheme}>
            <MemoryRouter>
              <AdminOverview />
            </MemoryRouter>
          </MuiThemeProvider>
        </ThemeProvider>
      </TestQueryProvider>,
    );

    expect(await screen.findByText(/Новых критических событий безопасности: 2/)).toBeInTheDocument();
    expect(await screen.findByText('новое')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отметить просмотренными' }));

    await waitFor(() => expect(posts).toBe(1));
    await waitFor(() => expect(screen.queryByText(/Новых критических событий безопасности/)).not.toBeInTheDocument());
    expect(screen.queryByText('новое')).not.toBeInTheDocument();
    expect(screen.getByText(/за 24ч всего: 2 · просмотрено/)).toBeInTheDocument();
  });
});
