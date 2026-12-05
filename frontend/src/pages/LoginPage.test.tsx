import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { TestQueryProvider } from '../test/TestQueryProvider';
import { LoginPage } from './LoginPage';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const user = { id: 'u1', email: 'admin@test.dev', first_name: 'A', last_name: 'B', role: 'admin', is_admin: true, is_active: true, email_verified: true };

const renderLogin = () =>
  render(
    <TestQueryProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div>Главная</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </TestQueryProvider>,
  );

const fillCredentials = () => {
  fireEvent.change(screen.getByLabelText('Электронная почта'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'secret-pass' } });
};

describe('LoginPage', () => {
  it('asks for the 2FA code after a correct password and sends it', async () => {
    const bodies: Array<Record<string, string>> = [];
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 })),
      http.post(`${BASE}/auth/login`, async ({ request }) => {
        const body = (await request.json()) as Record<string, string>;
        bodies.push(body);
        if (!body.otp_code) return HttpResponse.json({ detail: 'mfa_required' }, { status: 401 });
        if (body.otp_code !== '123456') return HttpResponse.json({ detail: 'Invalid otp code' }, { status: 401 });
        return HttpResponse.json(user);
      }),
    );
    renderLogin();
    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    const otp = await screen.findByLabelText('Код из приложения');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.change(otp, { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
    expect(await screen.findByText(/Неверный код из приложения/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Код из приложения'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
    expect(await screen.findByText('Главная')).toBeInTheDocument();
    expect(bodies.map((b) => b.otp_code)).toEqual([undefined, '000000', '123456']);
  });

  it('shows a readable message for wrong credentials', async () => {
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 })),
      http.post(`${BASE}/auth/login`, () => HttpResponse.json({ detail: 'Invalid credentials' }, { status: 401 })),
    );
    renderLogin();
    fillCredentials();
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));
    await waitFor(() => expect(screen.getByText('Неверный email или пароль')).toBeInTheDocument());
    expect(screen.queryByLabelText('Код из приложения')).not.toBeInTheDocument();
  });
});
