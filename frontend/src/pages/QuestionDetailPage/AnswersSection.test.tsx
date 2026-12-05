import { fireEvent, render, screen } from '@testing-library/react';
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

  it('offers hints before the hidden answer and shows taken ones as cards', () => {
    const onHint = vi.fn();
    const answer = { id: 'a1', content: [{ type: 'paragraph', data: { text: 'ЭТАЛОН' } }] } as never;
    const hints = ['С чего зайти к вопросу о GIL?', '1. Зачем нужен.\n2. Когда отпускается.'];
    const { rerender } = renderSection({ answers: [answer], hidden: true, hints, hintsTaken: 0, onHint });
    expect(screen.getByText(/2 подсказки перед ответом/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Нужна подсказка/ }));
    expect(onHint).toHaveBeenCalled();
    expect(screen.queryByText('ЭТАЛОН')).not.toBeInTheDocument();

    rerender(
      <MuiThemeProvider theme={darkTheme}>
        <AnswersSection
          answers={[answer]}
          expanded={[]}
          onToggle={vi.fn()}
          isAdmin={false}
          onAdd={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          hidden
          hints={hints}
          hintsTaken={1}
          onHint={onHint}
        />
      </MuiThemeProvider>,
    );
    expect(screen.getByText(hints[0])).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ещё подсказка: план ответа/ })).toBeInTheDocument();
    expect(screen.getByText(/С планом ответа максимум — «Частично»/)).toBeInTheDocument();
  });
});
