import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import type { AIReview } from '../../types';
import { QuestionSteps } from './QuestionSteps';
import { DEFAULT_OPTIONS, newSession } from './session';

const renderSteps = (ui: React.ReactNode) =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>{ui}</MuiThemeProvider>
    </ThemeProvider>,
  );

describe('QuestionSteps', () => {
  it('numbers every question, says its outcome and opens it on click', () => {
    const session = newSession(['a', 'b', 'c', 'd'], DEFAULT_OPTIONS, 0);
    session.results = {
      a: { answer: 'x', review: { score: 9 } as AIReview, self: 'knew' },
      b: { answer: '', revealed: true, self: 'missed' },
      c: { answer: 'черновик' },
    };
    const onOpen = vi.fn();
    renderSteps(<QuestionSteps plan={['a', 'b', 'c', 'd']} session={session} currentIndex={2} onOpen={onOpen} />);

    expect(screen.getByText('Вопрос 3 из 4')).toBeInTheDocument();
    expect(screen.getByText('Отвечено: 3 из 4')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вопрос 1: прошёл (ИИ 9/10)' })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Вопрос 2: не прошёл (подсмотрен эталон)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вопрос 3: есть ответ, не оценён' })).toHaveAttribute('aria-current', 'step');
    fireEvent.click(screen.getByRole('button', { name: 'Вопрос 4: ещё без ответа' }));
    expect(onOpen).toHaveBeenCalledWith(3);
    // легенда объясняет цвета
    for (const label of ['Прошёл', 'Частично', 'Не прошёл', 'Без оценки', 'Не начат']) expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('counts a constructor build as an answer and names its score', () => {
    const session = newSession(['a', 'b'], DEFAULT_OPTIONS, 0);
    session.results = {
      a: { answer: '', build: { order: [], score: 6 }, self: 'partial' },
      b: { answer: '', build: { order: [{ id: 's1' }] as never } },
    };
    renderSteps(<QuestionSteps plan={['a', 'b']} session={session} currentIndex={0} onOpen={() => {}} />);
    expect(screen.getByRole('button', { name: 'Вопрос 1: частично (сборка 6/10)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вопрос 2: есть ответ, не оценён' })).toBeInTheDocument();
  });

  it('falls back to a progress bar for a single question', () => {
    renderSteps(<QuestionSteps plan={['a']} session={newSession(['a'], DEFAULT_OPTIONS, 0)} currentIndex={0} onOpen={() => {}} />);
    expect(screen.getByRole('progressbar', { name: 'Вопрос 1 из 1' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
