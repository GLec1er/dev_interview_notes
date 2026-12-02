import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { darkTheme } from '../../theme/muiTheme';
import { AnswersSection } from './AnswersSection';

const renderSection = (props: Partial<React.ComponentProps<typeof AnswersSection>>) =>
  render(
    <MuiThemeProvider theme={darkTheme}>
      <AnswersSection
        answers={[]}
        expanded={[]}
        onToggle={vi.fn()}
        isAdmin={false}
        onAdd={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        {...props}
      />
    </MuiThemeProvider>,
  );

describe('AnswersSection', () => {
  it('shows "no answers" when the list is genuinely empty', () => {
    renderSection({});
    expect(screen.getByText('Пока нет ответов')).toBeInTheDocument();
  });

  it('shows a load error (with retry) instead of "no answers" when loading failed', () => {
    const onRetry = vi.fn();
    renderSection({ loadFailed: true, onRetry });
    expect(screen.getByText(/Не удалось загрузить ответы/)).toBeInTheDocument();
    expect(screen.queryByText('Пока нет ответов')).not.toBeInTheDocument();
    screen.getByRole('button', { name: 'Повторить' }).click();
    expect(onRetry).toHaveBeenCalled();
  });
});
