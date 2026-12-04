import { MemoryRouter } from 'react-router-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import { BitDialog } from './BitDialog';
import type { BitSection } from './BitDialog';
import { bitSay, resetBitForTests } from './bitVoice';

const renderDialog = (section: BitSection, isAuthenticated = true) =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <MemoryRouter>
          <BitDialog open onClose={() => {}} section={section} isAuthenticated={isAuthenticated} />
        </MemoryRouter>
      </MuiThemeProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  resetBitForTests();
  window.localStorage.removeItem('bit:sound');
});

describe('BitDialog', () => {
  it('cycles page tips with a visible counter', () => {
    renderDialog('roadmap');
    expect(screen.getByText(/Совет · 1 из 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ещё совет' }));
    expect(screen.getByText(/Совет · 2 из 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ещё совет' }));
    expect(screen.getByText(/1 из 2/)).toBeInTheDocument();
  });

  it('offers a page action when there is one, otherwise only «Понятно»', () => {
    const { unmount } = renderDialog('questions');
    expect(screen.getByRole('link', { name: 'Собеседование по компании' })).toHaveAttribute('href', '/companies');
    unmount();
    renderDialog('roadmap');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Понятно' })).toBeInTheDocument();
  });

  it('shows what Bit said recently', () => {
    act(() => bitSay('Шаг «Основы» закрыт!', 'cheer'));
    renderDialog('roadmap');
    expect(screen.getByText('Недавно говорил')).toBeInTheDocument();
    expect(screen.getByText('Шаг «Основы» закрыт!')).toBeInTheDocument();
  });

  it('toggles sound and remembers the choice', () => {
    renderDialog('home');
    const toggle = screen.getByRole('button', { name: 'Выключить звук Бита' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Включить звук Бита' })).toHaveAttribute('aria-pressed', 'false');
    expect(window.localStorage.getItem('bit:sound')).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Включить звук Бита' }));
  });
});
