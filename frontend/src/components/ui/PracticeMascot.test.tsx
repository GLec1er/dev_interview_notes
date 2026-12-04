import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthProvider } from '../../context/AuthContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import { TestQueryProvider } from '../../test/TestQueryProvider';
import { PracticeMascot } from './PracticeMascot';
import { bitSay } from './bitVoice';

const server = setupServer(http.get('*/auth/me', () => new HttpResponse(null, { status: 401 })));
beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const renderMascot = (extra?: React.ReactNode) =>
  render(
    <TestQueryProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ThemeProvider>
        <MuiThemeProvider theme={darkTheme}>
          <AuthProvider>
            <MemoryRouter initialEntries={['/questions']}>
              <PracticeMascot />
              {extra}
            </MemoryRouter>
          </AuthProvider>
        </MuiThemeProvider>
      </ThemeProvider>
    </TestQueryProvider>,
  );

describe('PracticeMascot speech', () => {
  it('does not repeat a line said before it mounted, shows new lines and hides on click', async () => {
    bitSay('старая реплика');
    renderMascot();
    expect(screen.queryByText('старая реплика')).not.toBeInTheDocument();

    act(() => bitSay('Хардкор-режим включён!', 'fire'));
    expect(screen.getByRole('status')).toHaveTextContent('Бит: Хардкор-режим включён!');
    const bubble = await screen.findByText('Хардкор-режим включён!', { selector: 'p' });

    fireEvent.click(bubble);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('keeps a line said in reply to the click that happened outside the bubble', async () => {
    renderMascot(<button type="button" onClick={() => bitSay('Шаг закрыт!', 'cheer')}>Отметить</button>);
    act(() => bitSay('старая реплика'));
    await screen.findByText('старая реплика', { selector: 'p' });
    await act(async () => new Promise((r) => setTimeout(r, 450)));
    fireEvent.click(screen.getByRole('button', { name: 'Отметить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Бит: Шаг закрыт!');
  });
});
