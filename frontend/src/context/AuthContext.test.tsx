import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from './AuthContext';
import { TestQueryProvider } from '../test/TestQueryProvider';
import { useAuth } from './auth-context';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const Probe = () => {
  const { user, logout, updateProfile, isLoading } = useAuth();
  if (isLoading) return <p>loading</p>;
  return (
    <>
      <p>{user ? `user:${user.email}` : 'anonymous'}</p>
      <button onClick={() => void logout()}>logout</button>
      <button onClick={() => void updateProfile('A', 'B', null)}>clear-avatar</button>
    </>
  );
};

describe('AuthProvider.logout', () => {
  it('clears local state even when the logout request fails', async () => {
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: '1', email: 'a@b.c' })),
      http.post(`${BASE}/auth/logout`, () => HttpResponse.json({ detail: 'boom' }, { status: 500 })),
    );
    render(
      <TestQueryProvider><AuthProvider>
        <Probe />
      </AuthProvider></TestQueryProvider>,
    );
    expect(await screen.findByText('user:a@b.c')).toBeInTheDocument();
    fireEvent.click(screen.getByText('logout'));
    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument());
  });

  it('sends avatar_url: null when the avatar is cleared', async () => {
    let body: Record<string, unknown> | null = null;
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ id: '1', email: 'a@b.c', avatar_url: 'https://x/y.png' })),
      http.put(`${BASE}/auth/me`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: '1', email: 'a@b.c', avatar_url: null });
      }),
    );
    render(
      <TestQueryProvider><AuthProvider>
        <Probe />
      </AuthProvider></TestQueryProvider>,
    );
    await screen.findByText('user:a@b.c');
    fireEvent.click(screen.getByText('clear-avatar'));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toHaveProperty('avatar_url', null);
  });
});
