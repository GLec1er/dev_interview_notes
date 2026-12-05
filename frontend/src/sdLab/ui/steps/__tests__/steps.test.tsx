import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider } from '@mui/material';
import { darkTheme, lightTheme } from '../../../../theme/muiTheme';
import { loadChapter } from '../../../chapters';
import { fmt } from '../../format';
import { LabProvider } from '../../LabContext';
import type { UiLab } from '../../labTypes';
import { ApiStep } from '../ApiStep';
import { jsonTokens, sqlTokens } from '../helpers';
import { EstStep } from '../EstStep';
import { ReqStep } from '../ReqStep';

let L: UiLab;
beforeAll(async () => {
  L = (await loadChapter(7)) as unknown as UiLab;
});
beforeEach(() => localStorage.clear());

const renderStep = (el: ReactElement, dark = false) =>
  render(
    <ThemeProvider theme={dark ? darkTheme : lightTheme}>
      <LabProvider
        L={L}
        book={{ title: 'System Design Interview, Vol. 2' }}
        toast={() => undefined}
        ask={async () => true}
      >
        {el}
      </LabProvider>
    </ThemeProvider>,
  );

describe('ReqStep', () => {
  it('отметка требования и «Проверить» дают счёт и пояснения', () => {
    renderStep(<ReqStep />);
    const first = L.requirements.groups[0].items[0];
    fireEvent.click(screen.getByRole('checkbox', { name: first.text }));
    fireEvent.click(screen.getByRole('button', { name: 'Проверить' }));

    let ok = 0,
      total = 0;
    L.requirements.groups.forEach((g, gi) =>
      g.items.forEach((it, ii) => {
        total++;
        if ((gi === 0 && ii === 0) === it.in) ok++;
      }),
    );
    expect(screen.getByRole('status')).toHaveTextContent(`Верно ${ok} из ${total}`);
    expect(screen.getByText(L.requirements.conclusion)).toBeInTheDocument();
    expect(screen.getAllByText('входит.').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Скрыть ответы' })).toBeInTheDocument();
  });

  it('чип NFR открывает вкладку «Понятия NFR» с карточкой', () => {
    const { container } = renderStep(<ReqStep />, true);
    const nfr = L.requirements.groups.flatMap((g) => g.items).find((it) => it.nfr)!.nfr!;
    const name = L.requirements.nfr!.find((n) => n.id === nfr)!.name;
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${name} · `) })[0]);
    expect(screen.getByRole('tab', { name: /Понятия NFR/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(container.querySelector('#nfr-' + nfr)).not.toBeNull();
  });
});

describe('EstStep', () => {
  it('ползунок оценки меняет число в расчёте', () => {
    renderStep(<EstStep />);
    const calc = () => screen.getByTestId('est-calc-0').textContent || '';
    expect(calc()).toContain(fmt(1000000));
    const slider = screen.getByRole('slider', { name: L.estimate.inputs[0].label });
    fireEvent.change(slider, { target: { value: 2000000 } });
    expect(calc()).toContain(fmt(2000000));
    expect(screen.getByTestId('est-val-0').textContent).toContain(fmt((2000000 * 0.7) / 3));
  });

  it('ползунок сценария ходит по stops и показывает «без сценария было бы»', () => {
    renderStep(<EstStep />);
    expect(screen.queryByText(/без сценария было бы/)).toBeNull();
    const flash = L.scenario.find((x) => x.id === 'flash')!;
    fireEvent.change(screen.getByRole('slider', { name: flash.label }), {
      target: { value: flash.stops.indexOf(10) },
    });
    expect(screen.getByText('×10')).toBeInTheDocument();
    expect(screen.getAllByText(/без сценария было бы/).length).toBeGreaterThan(0);
  });
});

describe('ApiStep', () => {
  it('клик по ручке показывает её контракт', () => {
    renderStep(<ApiStep />);
    const pane = () => screen.getByTestId('ep-pane');
    // по умолчанию открыта ключевая ручка главы
    expect(within(pane()).getByText('Создать бронь')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Открыл страницу отеля/ }));
    expect(within(pane()).getByText('Страница отеля')).toBeInTheDocument();
    expect(within(pane()).getByText('HOTEL_NOT_FOUND')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Открыл страницу отеля/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('чип таблицы открывает вкладку «Таблицы подробно»', () => {
    const { container } = renderStep(<ApiStep />, true);
    fireEvent.click(screen.getByRole('button', { name: /Нажал «Забронировать»/ }));
    fireEvent.click(
      within(screen.getByTestId('ep-pane')).getByRole('button', { name: /пишет reservation$/ }),
    );
    expect(screen.getByRole('tab', { name: /Таблицы подробно/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(container.querySelector('#tbl-reservation')).not.toBeNull();
  });
});

describe('подсветка кода', () => {
  it('JSON: ключи, строки и числа', () => {
    const src = JSON.stringify({ a: 'x', n: 2, ok: true }, null, 2);
    const t = jsonTokens(src);
    expect(t.filter(([, k]) => k === 'key').map(([s]) => s)).toEqual(['"a"', '"n"', '"ok"']);
    expect(t.filter(([, k]) => k === 'str').map(([s]) => s)).toEqual(['"x"']);
    expect(t.filter(([, k]) => k === 'num').map(([s]) => s)).toEqual(['2', 'true']);
    expect(t.map(([s]) => s).join('')).toBe(src);
  });
  it('SQL: ключевые слова не подсвечиваются внутри комментария', () => {
    const src = "-- WHERE в комментарии\nUPDATE t SET a = 'RUB' WHERE id = 1;";
    const t = sqlTokens(src);
    expect(t[0]).toEqual(['-- WHERE в комментарии', 'comment']);
    expect(t.filter(([, k]) => k === 'key').map(([s]) => s)).toEqual(['UPDATE', 'SET', 'WHERE']);
    expect(t.filter(([, k]) => k === 'str').map(([s]) => s)).toEqual(["'RUB'"]);
    expect(t.map(([s]) => s).join('')).toBe(src);
  });
});
