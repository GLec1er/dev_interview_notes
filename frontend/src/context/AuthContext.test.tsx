import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from './AuthContext';
import { useAuth } from './auth-context';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const Probe = () => {
  const { user, logout, isLoading } = useAuth();
  if (isLoading) return <p>loading</p>;
  return (
    <>
      <p>{user ? `user:${user.email}` : 'anonymous'}</p>
      <button onClick={() => void logout()}>logout</button>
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
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText('user:a@b.c')).toBeInTheDocument();
    fireEvent.click(screen.getByText('logout'));
    await waitFor(() => expect(screen.getByText('anonymous')).toBeInTheDocument());
  });
});
