import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import type { AIReviewStatus } from '../../types';
import { taskLang, type PracticeTask, type RunOutcome } from '../practice/task';
import { CodeTaskPanel } from './CodeTaskPanel';
import { GradeScale } from './GradeScale';
import { codeQuestionLine } from './bitInterview';
import { scoreOf, type QuestionResult } from './session';

const setMastery = vi.fn();
const reviewMutate = vi.fn();
vi.mock('../../queries/progress', () => ({ useSetMastery: () => ({ mutate: setMastery }) }));
vi.mock('../../queries/interview', () => ({
  useAIReview: () => ({ mutate: reviewMutate, isPending: false, isError: false, error: null }),
  aiReviewErrorMessage: () => 'ИИ недоступен',
}));
vi.mock('../practice/CodeEditor', () => ({
  default: ({ value, onChange, ariaLabel }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) => (
    <textarea aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
const runMock = vi.fn<() => Promise<RunOutcome>>();
const snapshot = { status: 'ready' as const, error: null };
vi.mock('../practice/runner', () => ({
  CASE_TIMEOUT_MS: 4000,
  RunnerUnavailableError: class extends Error {},
  getRunner: () => ({
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
    warmUp: () => Promise.resolve(),
    stop: vi.fn(),
    preview: () => Promise.resolve([]),
    run: () => runMock(),
  }),
}));

const task: PracticeTask = {
  entry: 'double',
  starter: 'def double(x):\n    pass\n',
  compare: 'exact',
  cases: [
    { args: [2], expected: 4, example: true },
    { args: [0], expected: 0 },
    { args: [-3], expected: -6 },
    { args: [5], expected: 10 },
  ],
};
const aiOn = { enabled: true, daily_limit: 30, used_today: 0 } as AIReviewStatus;
const aiOff = { enabled: false, daily_limit: 0, used_today: 0 } as AIReviewStatus;

let latest: QuestionResult | undefined;
const Harness = ({ ai, practice = task }: { ai: AIReviewStatus; practice?: PracticeTask }) => {
  const [result, setResult] = useState<QuestionResult | undefined>();
  return (
    <>
      <CodeTaskPanel
        questionId="q1"
        task={practice}
        result={result}
        onChange={(patch) =>
          setResult((r) => {
            latest = { answer: '', ...r, ...patch };
            return latest;
          })
        }
        answerBlocks={[]}
        answersLoading={false}
        answersFailed={false}
        ai={ai}
      />
      <GradeScale result={result} aiAvailable={ai.enabled} build="with_text" kind={taskLang(practice) === 'sql' ? 'sql' : 'code'} />
    </>
  );
};

const renderPanel = (ai: AIReviewStatus, practice?: PracticeTask) =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <Harness ai={ai} practice={practice} />
      </MuiThemeProvider>
    </ThemeProvider>,
  );

const threeOfFour: RunOutcome = {
  kind: 'all',
  passed: 3,
  total: 4,
  results: [0, 1, 2, 3].map((index) => ({ index, status: index === 2 ? ('fail' as const) : ('pass' as const), got: '0', stdout: '', ms: 1 })),
};

beforeEach(() => {
  latest = undefined;
  setMastery.mockReset();
  reviewMutate.mockReset();
  runMock.mockReset();
});

describe('CodeTaskPanel', () => {
  it('fixes the tests score on the first submission and averages it with the self-assessed explanation', async () => {
    runMock.mockResolvedValue(threeOfFour);
    renderPanel(aiOff);
    const editor = await screen.findByLabelText('Решение: функция double');
    fireEvent.change(editor, { target: { value: 'def double(x):\n    return x + x if x >= 0 else x\n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать код' }));

    const status = await screen.findByRole('status', { name: 'Результат кода' });
    expect(within(status).getByText(/тесты 3 из 4/)).toBeInTheDocument();
    expect(latest?.code?.score).toBe(8);
    expect(latest?.withText).toBe(true);
    // балл зафиксирован: сдать ещё раз нельзя, запускать примеры — можно
    expect(screen.queryByRole('button', { name: 'Сдать код' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Запустить' })).toBeEnabled();
    expect(scoreOf(latest)).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: /Частично/ }));
    expect(latest?.textSelf).toBe('partial');
    // итог: ⌊(8 + 6) / 2⌋ = 7 — «Частично»
    expect(scoreOf(latest)).toBe(7);
    expect(setMastery).toHaveBeenLastCalledWith({ id: 'q1', level: 'partial' });
    expect(screen.getByText(/Тесты 8\/10 · объяснение 6\/10/)).toBeInTheDocument();
    expect(screen.getByText('Итог: 7/10 (код 8, объяснение 6)')).toBeInTheDocument();
  });

  it('sends the code and the test result to the AI together with the explanation', async () => {
    runMock.mockResolvedValue(threeOfFour);
    renderPanel(aiOn);
    const editor = await screen.findByLabelText('Решение: функция double');
    fireEvent.change(editor, { target: { value: 'def double(x):\n    return 2 * x\n' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать код' }));
    await screen.findByRole('status', { name: 'Результат кода' });

    fireEvent.change(screen.getByLabelText('Ваше объяснение'), { target: { value: 'Умножаю на два, O(1).' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));
    const [{ answer }] = reviewMutate.mock.calls[0];
    expect(answer).toMatch(/^Умножаю на два, O\(1\)\.\n\nКод кандидата \(тесты: пройдено 3 из 4\)/);
    expect(answer).toContain('return 2 * x');
  });

  it('asks for an SQL query and sends it to the AI as SQL', async () => {
    const sqlTask: PracticeTask = {
      lang: 'sql',
      schema: 'CREATE TABLE t (x int);',
      columns: ['x'],
      starter: 'SELECT x FROM t;\n',
      compare: 'ordered',
      cases: [{ setup: 'INSERT INTO t VALUES (1);', expected: [[1]], example: true }, { expected: [] }, { expected: [] }, { expected: [] }],
    };
    runMock.mockResolvedValue(threeOfFour);
    renderPanel(aiOn, sqlTask);
    expect(screen.getByText('Часть 1 · Запрос')).toBeInTheDocument();
    expect(screen.getByText('Колонки результата: x · порядок строк важен')).toBeInTheDocument();
    expect(screen.getByText('Написать запрос, прогнать пример')).toBeInTheDocument();
    expect(codeQuestionLine(1, 6, false, 'sql').text).toMatch(/SQL|базой/);
    const editor = await screen.findByLabelText('Решение: SQL-запрос');
    fireEvent.change(editor, { target: { value: 'SELECT x FROM t ORDER BY x;' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать код' }));
    await screen.findByRole('status', { name: 'Результат кода' });

    fireEvent.change(screen.getByLabelText('Ваше объяснение'), { target: { value: 'Сортирую по x.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));
    const [{ answer }] = reviewMutate.mock.calls[0];
    expect(answer).toContain('Запрос кандидата (тесты: пройдено 3 из 4):\n```sql\nSELECT x FROM t ORDER BY x;\n```');
  });
});
