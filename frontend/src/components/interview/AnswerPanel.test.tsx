import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import type { AIReview, AIReviewStatus } from '../../types';
import { AnswerPanel } from './AnswerPanel';
import { GradeScale } from './GradeScale';
import type { QuestionResult } from './session';

const setMastery = vi.fn();
const reviewMutate = vi.fn();
let reviewState = { isPending: false, isError: false, error: null as unknown };

vi.mock('../../queries/progress', () => ({ useSetMastery: () => ({ mutate: setMastery }) }));
vi.mock('../../queries/interview', () => ({
  useAIReview: () => ({ mutate: reviewMutate, ...reviewState }),
  aiReviewErrorMessage: () => 'ИИ недоступен',
}));

const aiOn: AIReviewStatus = { enabled: true, daily_limit: 30, used_today: 0 } as AIReviewStatus;

/** Панель вместе со шкалой, как на странице: результат живёт в состоянии, как в сессии. */
const Harness = ({ ai, initial, hints }: { ai: AIReviewStatus | undefined; initial?: QuestionResult; hints?: string[] }) => {
  const [result, setResult] = useState<QuestionResult | undefined>(initial);
  return (
    <>
      <AnswerPanel
        questionId="q1"
        result={result}
        onChange={(patch) => setResult((r) => ({ answer: '', ...r, ...patch }))}
        ai={ai}
        aiPending={false}
        answerBlocks={[{ type: 'text', data: { text: 'ЭТАЛОН' } } as never]}
        answersLoading={false}
        answersFailed={false}
        hints={hints}
      />
      <GradeScale result={result} aiAvailable={Boolean(ai?.enabled)} hintsTotal={hints?.length ?? 0} />
    </>
  );
};

const renderPanel = (ai: AIReviewStatus | undefined, initial?: QuestionResult, hints?: string[]) =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <Harness ai={ai} initial={initial} hints={hints} />
      </MuiThemeProvider>
    </ThemeProvider>,
  );

describe('AnswerPanel grading', () => {
  beforeEach(() => {
    setMastery.mockReset();
    reviewMutate.mockReset();
    reviewState = { isPending: false, isError: false, error: null };
  });

  it('hides self-assessment while AI grades, and sets the level from the AI score', () => {
    reviewMutate.mockImplementation((_vars, { onSuccess }) => onSuccess({ score: 6, summary: 'ok', strengths: [], gaps: [], mistakes: [] } as unknown as AIReview));
    renderPanel(aiOn);
    expect(screen.queryByRole('group', { name: 'Своя оценка ответа' })).not.toBeInTheDocument();
    expect(screen.getByText('Оценку поставит ИИ, когда сдадите ответ.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: 'мой ответ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));

    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'partial' });
    expect(screen.getByText('Оценка ИИ: 6/10')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Своя оценка ответа' })).not.toBeInTheDocument();
  });

  it('peeking at the reference before grading counts as failed and locks the AI check', () => {
    renderPanel(aiOn, { answer: 'черновик' });
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть эталон' }));
    // сначала спрашиваем: случайный клик не должен стоить вопроса
    expect(setMastery).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть' }));

    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'failed' });
    expect(screen.getByText('ЭТАЛОН')).toBeInTheDocument();
    expect(screen.getByText('Подсмотрен эталон')).toBeInTheDocument();
    // диалог ещё закрывается и прячет страницу от a11y-дерева
    expect(screen.getByRole('button', { name: 'Сдать ответ', hidden: true })).toBeDisabled();
    expect(screen.queryByRole('group', { name: 'Своя оценка ответа', hidden: true })).not.toBeInTheDocument();
  });

  it('opens the reference freely once the answer is graded', () => {
    renderPanel(aiOn, { answer: 'x', self: 'knew', review: { score: 9, summary: '', strengths: [], gaps: [], mistakes: [] } as unknown as AIReview });
    fireEvent.click(screen.getByRole('button', { name: 'Показать эталон' }));
    expect(screen.getByText('ЭТАЛОН')).toBeInTheDocument();
    expect(setMastery).not.toHaveBeenCalled();
  });

  it('falls back to self-assessment when AI is off or failed', () => {
    const { unmount } = renderPanel({ ...aiOn, enabled: false });
    expect(screen.getByRole('group', { name: 'Своя оценка ответа' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Частично/ }));
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'partial' });
    unmount();

    reviewState = { isPending: false, isError: true, error: new Error('x') };
    renderPanel(aiOn, { answer: 'x' });
    expect(screen.getByText(/ИИ не смог проверить ответ/)).toBeInTheDocument();
  });
});

const HINTS = ['С какой стороны зайти к задаче?', '1. Первый шаг.\n2. Второй шаг.'];

describe('AnswerPanel hint ladder', () => {
  beforeEach(() => {
    setMastery.mockReset();
    reviewMutate.mockReset();
    reviewState = { isPending: false, isError: false, error: null };
  });

  it('opens hints one by one and shows the score cap of the next one', () => {
    renderPanel(aiOn, { answer: '' }, HINTS);
    fireEvent.click(screen.getByRole('button', { name: 'Подсказка 1 из 2 · потолок 8/10' }));
    expect(screen.getByText(HINTS[0])).toBeInTheDocument();
    expect(screen.getByText('Подсказки: 1 из 2 · потолок 8/10')).toBeInTheDocument();
    // подсказка не стоит вопроса: прогресс не трогаем, пока нет оценки
    expect(setMastery).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Подсказка 2 из 2 · потолок 6/10' }));
    expect(screen.getByText('Первый шаг.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Подсказка \d из 2/ })).not.toBeInTheDocument();
    // эталон по-прежнему доступен как последняя ступень
    expect(screen.getByRole('button', { name: 'Подсмотреть эталон' })).toBeInTheDocument();
  });

  it('sends the hint count to the AI check and to the progress', () => {
    reviewMutate.mockImplementation((_vars, { onSuccess }) =>
      onSuccess({ score: 8, raw_score: 9, hints: 1, summary: 'ok', strengths: [], gaps: [], mistakes: [] } as unknown as AIReview),
    );
    renderPanel(aiOn, { answer: 'мой ответ', hints: 1 }, HINTS);
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));

    expect(reviewMutate).toHaveBeenCalledWith({ questionId: 'q1', answer: 'мой ответ', hints: 1 }, expect.anything());
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'passed', hints: 1 });
    expect(screen.getByText('ИИ поставил 9, с подсказкой — 8')).toBeInTheDocument();
  });

  it('after the answer plan self-assessment tops out at «Частично»', () => {
    renderPanel({ ...aiOn, enabled: false }, { answer: 'x', hints: 2 }, HINTS);
    expect(screen.getByRole('button', { name: /Прошёл/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Частично/ }));
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'partial', hints: 2 });
  });

  it('shows no ladder for a question without hints', () => {
    renderPanel(aiOn, { answer: '' });
    expect(screen.queryByRole('button', { name: /Подсказка/ })).not.toBeInTheDocument();
  });
});
