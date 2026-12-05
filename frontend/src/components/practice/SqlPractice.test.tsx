import { fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { darkTheme } from '../../theme/muiTheme';
import { PracticeSection } from './PracticeSection';
import type { PracticeLang, RunKind, RunOutcome, SqlTask } from './task';

vi.mock('./CodeEditor', () => ({
  default: ({ value, onChange, ariaLabel, lang }: { value: string; onChange: (v: string) => void; ariaLabel?: string; lang?: string }) => (
    <textarea aria-label={ariaLabel} data-lang={lang} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

// PostgreSQL в jsdom не поднять: раннер подменяем, а сам харнесс проверяет sqlHarness.test.ts на PGlite
const runMock = vi.fn<(task: SqlTask, code: string, kind: RunKind) => Promise<RunOutcome>>();
const getRunnerMock = vi.fn<(lang: PracticeLang) => void>();
const snapshot = { status: 'ready' as const, error: null };
vi.mock('./runner', () => ({
  CASE_TIMEOUT_MS: 4000,
  RunnerUnavailableError: class extends Error {},
  getRunner: (lang: PracticeLang) => {
    getRunnerMock(lang);
    return {
      subscribe: () => () => {},
      getSnapshot: () => snapshot,
      warmUp: () => Promise.resolve(),
      stop: vi.fn(),
      preview: () => Promise.resolve([{ name: 'employees', columns: ['id', 'salary'], rows: [['1', '300'], ['2', null]], total: 2 }]),
      run: (task: SqlTask, code: string, kind: RunKind) => runMock(task, code, kind),
    };
  },
}));

const task: SqlTask = {
  lang: 'sql',
  schema: 'CREATE TABLE employees (id int PRIMARY KEY, salary int);',
  columns: ['second_salary'],
  starter: 'SELECT max(salary) AS second_salary FROM employees;\n',
  compare: 'unordered',
  cases: [
    { setup: "INSERT INTO employees VALUES (1, 300), (2, NULL);", expected: [[null]], example: true },
    { setup: 'INSERT INTO employees VALUES (1, 300), (2, 200);', expected: [[200]] },
    { expected: [[null]] },
  ],
};

const renderSection = () =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <PracticeSection task={task} slug="sql-second" />
      </MuiThemeProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  window.localStorage.clear();
  runMock.mockReset();
});

describe('SQL practice', () => {
  it('shows the contract, the schema, the example data and the expected rows', async () => {
    renderSection();
    expect(screen.getByText(/PostgreSQL прямо в браузере/)).toBeInTheDocument();
    expect(screen.getByText('Колонки результата: second_salary · порядок строк не важен')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Решить в редакторе' }));
    const editor = await screen.findByLabelText('Решение: SQL-запрос');
    expect(editor).toHaveValue(task.starter);
    expect(editor).toHaveAttribute('data-lang', 'sql');
    expect(getRunnerMock).toHaveBeenCalledWith('sql');

    // данные примера — из PGlite, NULL виден явно
    const data = await screen.findByRole('table', { name: 'employees' });
    expect(within(data).getByText('300')).toBeInTheDocument();
    expect(within(data).getByText('NULL')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Ожидаемый результат примера' })).getByText('NULL')).toBeInTheDocument();

    expect(screen.queryByText(/CREATE TABLE employees/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Схема базы' }));
    expect(screen.getByText(/CREATE TABLE employees/)).toBeInTheDocument();
  });

  it('shows test data and marks the rows that differ in a failed test', async () => {
    runMock.mockResolvedValue({
      kind: 'all',
      passed: 2,
      total: 3,
      results: [
        { index: 0, status: 'pass', ms: 1, table: { columns: ['second_salary'], rows: [[null]], total: 1 } },
        {
          index: 1,
          status: 'fail',
          ms: 1,
          table: { columns: ['second_salary'], rows: [['300']], total: 1 },
          missing: [0],
          extra: [0],
          input: [{ name: 'employees', columns: ['id', 'salary'], rows: [['1', '300'], ['2', '200']], total: 2 }],
        },
        { index: 2, status: 'pass', ms: 1, table: { columns: ['second_salary'], rows: [[null]], total: 1 } },
      ],
    });
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'Решить в редакторе' }));
    await screen.findByLabelText('Решение: SQL-запрос');
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));
    const results = await screen.findByRole('region', { name: 'Результаты тестов' });
    expect(within(results).getByText('Тесты: пройдено 2 из 3')).toBeInTheDocument();
    expect(within(results).getByText('Данные теста')).toBeInTheDocument();
    const expected = within(results).getByRole('table', { name: 'Ожидаемые строки' });
    const got = within(results).getByRole('table', { name: 'Полученные строки' });
    expect(within(expected).getByText('200').closest('tr')).toHaveAttribute('aria-invalid', 'true');
    expect(within(got).getByText('300').closest('tr')).toHaveAttribute('aria-invalid', 'true');
  });

  it('reports a query that does not run', async () => {
    runMock.mockResolvedValue({ kind: 'examples', passed: 0, total: 1, results: [], loadError: 'syntax error at or near "FORM"' });
    renderSection();
    fireEvent.click(screen.getByRole('button', { name: 'Решить в редакторе' }));
    await screen.findByLabelText('Решение: SQL-запрос');
    fireEvent.click(screen.getByRole('button', { name: 'Запустить' }));
    expect(await screen.findByText(/Запрос не выполнился/)).toBeInTheDocument();
    expect(screen.getByText('syntax error at or near "FORM"')).toBeInTheDocument();
  });
});
