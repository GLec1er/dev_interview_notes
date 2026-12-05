import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { lightTheme } from '../../../../theme/muiTheme';
import { loadChapter } from '../../../chapters';
import { refGraph } from '../../../engine';
import { LabProvider } from '../../LabContext';
import type { LabState } from '../../state';
import { fresh, storageKey } from '../../state';
import type { UiLab } from '../../labTypes';
import { SumStep } from '../SumStep';

vi.mock('../../../../components/ui/bitVoice', async (orig) => ({
  ...(await orig<typeof import('../../../../components/ui/bitVoice')>()),
  bitSay: vi.fn(),
}));

let L: UiLab;
beforeAll(async () => {
  L = (await loadChapter(7)) as unknown as UiLab;
});

const sumIdx = () => L.steps.findIndex((s) => s.kind === 'sum');
const saved = (): LabState => JSON.parse(localStorage.getItem(storageKey(L)) || 'null');

/** Глава 7 на шаге «Итог» со схемой из эталона углубления. */
const seed = (patch: Partial<LabState> = {}) =>
  localStorage.setItem(
    storageKey(L),
    JSON.stringify({
      v: 1,
      ...fresh(L),
      step: sumIdx(),
      graph: refGraph(L, 'deep'),
      reqChecked: true,
      ...patch,
    }),
  );

const renderSum = (ask = vi.fn(async () => true)) => {
  const toast = vi.fn();
  render(
    <MuiThemeProvider theme={lightTheme}>
      <LabProvider
        L={L}
        book={{ title: 'System Design Interview, Vol. 2' }}
        toast={toast}
        ask={ask}
      >
        <SumStep />
      </LabProvider>
    </MuiThemeProvider>,
  );
  return { toast, ask };
};

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('SumStep', () => {
  it('renders the summary from the reference graph', () => {
    seed();
    renderSum();
    expect(screen.getByRole('heading', { name: 'Итог' })).toBeInTheDocument();
    expect(screen.getByText('Твой результат')).toBeInTheDocument();
    expect(screen.getByText('Схема против эталона')).toBeInTheDocument();
    expect(screen.getByText('Твои решения против книги')).toBeInTheDocument();
    // схема та же, что у эталона: набор блоков совпадает, метрики посчитаны
    expect(screen.getByText('Набор блоков совпадает с эталоном.')).toBeInTheDocument();
    expect(screen.queryByText(/Схема не достроена/)).not.toBeInTheDocument();
    const blocks = screen.getByText('Блоков').closest('tr')!;
    const n = String(new Set(refGraph(L, 'deep').nodes.map((x) => L.blocks[x.type].name)).size);
    expect(within(blocks).getAllByText(n)).toHaveLength(2);
    // рассказ шкалой времени: первый шаг с 0-й по 5-ю минуту
    expect(screen.getByText('Рассказ на интервью с твоими цифрами')).toBeInTheDocument();
    expect(screen.getByText('0–5')).toBeInTheDocument();
    expect(screen.getByText('Ключевые компромиссы')).toBeInTheDocument();
    expect(screen.getByText(L.summary.pitfalls[0])).toBeInTheDocument();
    expect(screen.getByText(L.summary.questions[0].q)).toBeInTheDocument();
  });

  it('result tiles lead to their step', () => {
    seed();
    renderSum();
    fireEvent.click(screen.getByRole('button', { name: /Требования/ }));
    expect(window.location.hash).toBe('#' + L.steps.find((s) => s.kind === 'req')!.id);
  });

  it('copies the Markdown notes and toasts', async () => {
    seed();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { toast } = renderSum();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Скопировать конспект' })),
    );
    expect(writeText).toHaveBeenCalledTimes(1);
    const md = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(
      md.startsWith('# Глава 7. Hotel Reservation System\n\n## Рассказ\n1. **Требования.**'),
    ).toBe(true);
    expect(md).toContain('## Компромиссы\n- **Реляционная БД** вместо NoSQL:');
    expect(md).toContain('## Частые ошибки\n- ');
    expect(toast).toHaveBeenCalledWith('Конспект скопирован в Markdown.');
    expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
  });

  it('toasts when the clipboard is unavailable', async () => {
    seed();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) },
      configurable: true,
    });
    const { toast } = renderSum();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Скопировать конспект' })),
    );
    expect(toast).toHaveBeenCalledWith('Не удалось скопировать: браузер не дал доступ к буферу.');
  });

  it('restarts the chapter after confirmation', async () => {
    seed();
    const { ask } = renderSum();
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Начать главу заново' })),
    );
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    await waitFor(() => expect(saved().graph.nodes).toHaveLength(0));
    expect(saved().step).toBe(0);
    expect(window.location.hash).toBe('#' + L.steps[0].id);
  });

  it('keeps the chapter when restart is cancelled', async () => {
    seed();
    renderSum(vi.fn(async () => false));
    await act(async () =>
      fireEvent.click(screen.getByRole('button', { name: 'Начать главу заново' })),
    );
    expect(localStorage.getItem(storageKey(L))).toContain('"step":' + sumIdx());
    expect(screen.getByText('Твой результат')).toBeInTheDocument();
  });

  it('shows the mock interview result on top and removes it', () => {
    seed({
      ivResult: {
        ms: 50 * 60000,
        limit: 45,
        req: { ok: 10, total: 12 },
        goals: [
          {
            title: 'Дизайн',
            list: [
              { text: 'Все потоки доходят', ok: true },
              { text: 'Бронь быстрее 400 мс', ok: false },
            ],
          },
        ],
        probs: [{ title: 'Двойной клик', ok: true }],
      },
    });
    renderSum();
    expect(screen.getByText('Результат пробного интервью')).toBeInTheDocument();
    expect(screen.getByText('50:00')).toBeInTheDocument();
    expect(screen.getByText('из 45:00, не уложился')).toBeInTheDocument();
    expect(screen.getByText('10 из 12')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Убрать' }));
    expect(screen.queryByText('Результат пробного интервью')).not.toBeInTheDocument();
    expect(saved().ivResult).toBeNull();
  });

  it('is locked during the interview', () => {
    seed({ interview: { start: Date.now(), until: Date.now() + 45 * 60000 } });
    renderSum();
    expect(screen.getByText(/во время пробного интервью он закрыт/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Закончить интервью' })).toBeInTheDocument();
    expect(screen.queryByText('Схема против эталона')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Скопировать конспект' })).not.toBeInTheDocument();
  });
});
