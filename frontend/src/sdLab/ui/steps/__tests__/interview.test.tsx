import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { bitSay } from '../../../../components/ui/bitVoice';
import { darkTheme } from '../../../../theme/muiTheme';
import { loadChapter } from '../../../chapters';
import { refGraph } from '../../../engine';
import { InterviewBar } from '../../interview';
import { LabProvider } from '../../LabContext';
import { useLab } from '../../useLab';
import type { LabState } from '../../state';
import { fresh, storageKey } from '../../state';
import type { UiLab } from '../../labTypes';
import { IV_MIN, useInterview, useInterviewHidden } from '../../useInterview';
import { SumStep } from '../SumStep';

vi.mock('../../../../components/ui/bitVoice', async (orig) => ({
  ...(await orig<typeof import('../../../../components/ui/bitVoice')>()),
  bitSay: vi.fn(),
}));

let L: UiLab;
beforeAll(async () => {
  L = (await loadChapter(7)) as unknown as UiLab;
});

const saved = (): LabState => JSON.parse(localStorage.getItem(storageKey(L)) || 'null');

/** Минимальный каркас: кнопка старта, текущий шаг, признак «скрыть подсказки», полоса и «Итог». */
const Page = () => {
  const { step, setSt } = useLab();
  const { active, start } = useInterview();
  const hidden = useInterviewHidden();
  return (
    <>
      <button type="button" onClick={() => void start()}>
        Пробное интервью
      </button>
      {/* ученик строит схему во время интервью */}
      <button type="button" onClick={() => setSt((s) => ({ ...s, graph: refGraph(L, 'base') }))}>
        Собрать схему
      </button>
      <output data-testid="state">{JSON.stringify({ kind: step.kind, active, hidden })}</output>
      {step.kind === 'sum' && <SumStep />}
      <InterviewBar />
    </>
  );
};

const renderPage = () => {
  const ask = vi.fn(async () => true);
  render(
    <MuiThemeProvider theme={darkTheme}>
      <LabProvider
        L={L}
        book={{ title: 'System Design Interview, Vol. 2' }}
        toast={vi.fn()}
        ask={ask}
      >
        <Page />
      </LabProvider>
    </MuiThemeProvider>,
  );
  return { ask };
};
const state = () => JSON.parse(screen.getByTestId('state').textContent || '{}');
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'],
  });
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.mocked(bitSay).mockClear();
});
afterEach(() => vi.useRealTimers());

describe('mock interview', () => {
  it('starts from a clean chapter and ticks the timer', async () => {
    // старое состояние главы: шаг «Итог», отмеченные требования, схема
    localStorage.setItem(
      storageKey(L),
      JSON.stringify({ v: 1, ...fresh(L), step: 3, reqChecked: true, graph: refGraph(L, 'deep') }),
    );
    const { ask } = renderPage();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();

    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Пробное интервью' })),
    );
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Начать пробное интервью?' }),
    );
    const s = saved();
    expect(s.interview).toEqual({ start: Date.now(), until: Date.now() + IV_MIN * 60000 });
    expect(s.graph.nodes).toHaveLength(0);
    expect(s.reqChecked).toBe(false);
    expect(s.step).toBe(0);
    expect(state()).toMatchObject({ active: true, hidden: true });

    const bar = screen.getByRole('timer');
    expect(bar).toHaveTextContent('45:00');
    expect(bar).toHaveTextContent(`шаг 1: ${L.steps[0].title}`);
    await tick(61_000);
    expect(bar).toHaveTextContent('43:59');
    expect(bar).not.toHaveAttribute('data-late');
    await tick(39 * 60_000);
    expect(bar).toHaveTextContent('4:59');
    expect(bar).toHaveAttribute('data-late', 'true');
    await tick(5 * 60_000);
    expect(bar).toHaveTextContent('время вышло');
  });

  it('finishes with a result and opens the summary', async () => {
    const { ask } = renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Пробное интервью' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Собрать схему' }));
    await tick(12 * 60_000);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Закончить' })));
    expect(ask).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Закончить интервью и показать результат?' }),
    );
    const s = saved();
    expect(s.interview).toBeNull();
    expect(s.reqChecked).toBe(true);
    expect(s.ivResult).toMatchObject({
      ms: 12 * 60_000,
      limit: IV_MIN,
      req: { total: expect.any(Number) },
    });
    const mapSteps = L.steps.filter((x) => x.kind === 'map');
    expect(s.ivResult!.goals.map((g) => g.title)).toEqual(mapSteps.map((x) => x.title));
    // схема из эталона дизайна выполняет все его цели
    expect(s.ivResult!.goals[0].list.every((g) => g.ok)).toBe(true);
    expect(s.ivResult!.probs).toHaveLength(L.problems.filter((p) => p.options).length);

    expect(state()).toEqual({ kind: 'sum', active: false, hidden: false });
    expect(window.location.hash).toBe('#' + L.steps.find((x) => x.kind === 'sum')!.id);
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByText('Результат пробного интервью')).toBeInTheDocument();
    expect(screen.getByText('12:00')).toBeInTheDocument();
    expect(bitSay).toHaveBeenCalledTimes(1);
    expect(vi.mocked(bitSay).mock.calls[0][1]).toBe('cheer');
  });

  it('the locked summary finishes the interview too', async () => {
    localStorage.setItem(
      storageKey(L),
      JSON.stringify({
        v: 1,
        ...fresh(L),
        step: L.steps.findIndex((x) => x.kind === 'sum'),
        interview: { start: Date.now() - 50 * 60_000, until: Date.now() - 5 * 60_000 },
      }),
    );
    renderPage();
    expect(screen.getByRole('timer')).toHaveTextContent('время вышло');
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Закончить интервью' })),
    );
    expect(saved().ivResult).toMatchObject({ ms: 50 * 60_000 });
    expect(screen.getByText('из 45:00, не уложился')).toBeInTheDocument();
    expect(vi.mocked(bitSay).mock.calls[0][1]).toBe('calm');
  });

  it('keeps going when finish is cancelled', async () => {
    const { ask } = renderPage();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Пробное интервью' })),
    );
    ask.mockResolvedValueOnce(false);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Закончить' })));
    expect(saved().interview).not.toBeNull();
    expect(screen.getByRole('timer')).toBeInTheDocument();
  });
});
