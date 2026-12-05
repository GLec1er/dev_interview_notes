import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import { PracticeSection } from './PracticeSection';
import type { PracticeTask, RunKind, RunOutcome } from './task';

// Редактор в тестах — обычное поле: CodeMirror в jsdom не нужен
vi.mock('./CodeEditor', () => ({
  default: ({ value, onChange, ariaLabel }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) => (
    <textarea aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

// Раннер подменяем: Python в jsdom не запустить, а логику раннера проверяет runner.test.ts
const runMock = vi.fn<(task: PracticeTask, code: string, kind: RunKind) => Promise<RunOutcome>>();
const snapshot = { status: 'ready' as const, error: null };
vi.mock('./runner', () => ({
  CASE_TIMEOUT_MS: 4000,
  RunnerUnavailableError: class extends Error {},
  getRunner: () => ({
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
    warmUp: () => Promise.resolve(),
    stop: vi.fn(),
    run: (task: PracticeTask, code: string, kind: RunKind) => runMock(task, code, kind),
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
  ],
};

const renderSection = (props: Partial<Parameters<typeof PracticeSection>[0]> = {}) =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <PracticeSection task={task} slug="algo-double" {...props} />
      </MuiThemeProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  window.localStorage.clear();
  runMock.mockReset();
});

describe('PracticeSection', () => {
  it('opens the editor on demand with the starter code and the examples', async () => {
    renderSection();
    expect(screen.queryByLabelText('Решение: функция double')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Решить в редакторе' }));
    expect(await screen.findByLabelText('Решение: функция double')).toHaveValue(task.starter);
    expect(screen.getByText('double(2)')).toBeInTheDocument();
  });

  it('runs all tests, shows the failed one expanded and saves the code', async () => {
    runMock.mockResolvedValue({
      kind: 'all',
      passed: 2,
      total: 3,
      results: [
        { index: 0, status: 'pass', got: '4', stdout: '', ms: 1 },
        { index: 1, status: 'pass', got: '0', stdout: '', ms: 1 },
        { index: 2, status: 'fail', got: '6', stdout: 'debug\n', ms: 1 },
      ],
    });
    const onMarkPassed = vi.fn();
    renderSection({ canMarkPassed: true, onMarkPassed });
    fireEvent.click(screen.getByRole('button', { name: 'Решить в редакторе' }));
    const editor = await screen.findByLabelText('Решение: функция double');
    fireEvent.change(editor, { target: { value: 'def double(x):\n    return abs(x) * 2\n' } });
    expect(window.localStorage.getItem('practice:v1:algo-double')).toContain('abs(x)');

    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    const results = await screen.findByRole('region', { name: 'Результаты тестов' });
    expect(within(results).getByText('Тесты: пройдено 2 из 3')).toBeInTheDocument();
    expect(runMock).toHaveBeenCalledWith(task, 'def double(x):\n    return abs(x) * 2\n', 'all');
    // упавший тест раскрыт: вызов, ожидание, полученное и print
    expect(within(results).getByText('double(-3)')).toBeInTheDocument();
    expect(within(results).getByText('-6')).toBeInTheDocument();
    expect(within(results).getByText('debug')).toBeInTheDocument();
    // не все тесты прошли — отметку «Прошёл» не предлагаем
    expect(screen.queryByRole('button', { name: 'Отметить «Прошёл»' })).toBeNull();
    expect(onMarkPassed).not.toHaveBeenCalled();
  });

  it('offers to mark the question passed when every test passes', async () => {
    runMock.mockResolvedValue({
      kind: 'all',
      passed: 3,
      total: 3,
      results: [0, 1, 2].map((index) => ({ index, status: 'pass' as const, got: '0', stdout: '', ms: 1 })),
    });
    const onMarkPassed = vi.fn();
    window.localStorage.setItem('practice:v1:algo-double', 'def double(x):\n    return 2 * x\n');
    renderSection({ canMarkPassed: true, onMarkPassed });
    // код уже писали — редактор открыт сразу и с сохранённым кодом
    expect(await screen.findByLabelText('Решение: функция double')).toHaveValue('def double(x):\n    return 2 * x\n');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Отметить «Прошёл»' }));
    expect(onMarkPassed).toHaveBeenCalled();
  });

  it('shows a load error instead of test rows', async () => {
    runMock.mockResolvedValue({ kind: 'examples', passed: 0, total: 1, results: [], loadError: 'SyntaxError: expected \':\'' });
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'Решить в редакторе' }));
    await screen.findByLabelText('Решение: функция double');
    fireEvent.click(screen.getByRole('button', { name: 'Запустить' }));
    await waitFor(() => expect(screen.getByText(/Код не выполнился/)).toBeInTheDocument());
    expect(screen.getByText("SyntaxError: expected ':'")).toBeInTheDocument();
  });
});
