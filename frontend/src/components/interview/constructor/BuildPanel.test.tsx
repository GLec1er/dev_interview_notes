import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../../../context/ThemeContext';
import { darkTheme } from '../../../theme/muiTheme';
import type { AIReview, AIReviewStatus, ContentBlock } from '../../../types';
import { GradeScale } from '../GradeScale';
import type { QuestionResult } from '../session';
import { BuildPanel } from './BuildPanel';
import type { ConstructorTask } from './task';

const setMastery = vi.fn();
const reviewMutate = vi.fn();
vi.mock('../../../queries/progress', () => ({ useSetMastery: () => ({ mutate: setMastery }) }));
vi.mock('../../../queries/interview', () => ({
  useAIReview: () => ({ mutate: reviewMutate, isPending: false, isError: false, error: null }),
  aiReviewErrorMessage: () => 'ИИ недоступен',
}));

const STEPS = ['Завести стек', 'Для каждого символа', 'Положить в стек'];
const task: ConstructorTask = {
  kind: 'sequence',
  prompt: 'Соберите алгоритм',
  // куски вперемешку, плюс отвлекающий
  pieces: [
    { id: 'c', text: STEPS[2] },
    { id: 'x', text: 'Отсортировать строку' },
    { id: 'a', text: STEPS[0] },
    { id: 'b', text: STEPS[1] },
  ],
  mode: 'replace',
};
const withTextTask: ConstructorTask = { ...task, mode: 'with_text', textPrompt: 'Объясните сложность' };
const aiOn = { enabled: true, daily_limit: 30, used_today: 0 } as AIReviewStatus;
const aiOff = { enabled: false, daily_limit: 0, used_today: 0 } as AIReviewStatus;
const answer: ContentBlock[] = [
  { type: 'paragraph', data: { text: 'Суть' } },
  {
    type: 'constructor',
    data: {
      kind: 'sequence',
      solution: [
        { id: 'a', text: STEPS[0], indent: 0 },
        { id: 'b', text: STEPS[1], indent: 0 },
        { id: 'c', text: STEPS[2], indent: 1 },
      ],
    },
  },
];

let latest: QuestionResult | undefined;
const Harness = ({ initial, t = task, ai, blocks = answer }: { initial?: QuestionResult; t?: ConstructorTask; ai?: AIReviewStatus; blocks?: ContentBlock[] }) => {
  const [result, setResult] = useState<QuestionResult | undefined>(initial);
  return (
    <>
      <BuildPanel
        questionId="q1"
        task={t}
        result={result}
        onChange={(patch) =>
          setResult((r) => {
            latest = { answer: '', ...r, ...patch };
            return latest;
          })
        }
        answerBlocks={blocks}
        answersLoading={false}
        answersFailed={false}
        ai={ai}
      />
      <GradeScale result={result} aiAvailable={Boolean(ai?.enabled)} build={t.mode} kind={t.kind} />
    </>
  );
};

const renderPanel = (initial?: QuestionResult, t?: ConstructorTask, ai?: AIReviewStatus, blocks?: ContentBlock[]) =>
  render(
    <ThemeProvider>
      <MuiThemeProvider theme={darkTheme}>
        <Harness initial={initial} t={t} ai={ai} blocks={blocks} />
      </MuiThemeProvider>
    </ThemeProvider>,
  );

const add = (text: string) => fireEvent.click(screen.getByRole('button', { name: `Добавить в решение: ${text}` }));
const solutionRows = () => within(screen.getByRole('list', { name: 'Ваше решение' })).queryAllByRole('listitem');

describe('BuildPanel', () => {
  beforeEach(() => {
    setMastery.mockReset();
    reviewMutate.mockReset();
    latest = undefined;
  });

  it('builds the algorithm by tapping blocks and adjusting rows with the keyboard, then grades it without AI', () => {
    renderPanel();
    expect(screen.getByText('Балл посчитается по эталону сразу после сдачи сборки.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сдать сборку' })).toBeDisabled();

    add(STEPS[1]);
    add(STEPS[0]);
    add(STEPS[2]);
    expect(solutionRows()).toHaveLength(3);
    expect(screen.getByText(`Шаг «${STEPS[2]}» добавлен на позицию 3`)).toBeInTheDocument();

    // «Завести стек» поднимаем наверх, «Положить в стек» сдвигаем в тело цикла
    fireEvent.keyDown(screen.getByLabelText(`2. ${STEPS[0]}`), { key: 'ArrowUp', altKey: true });
    fireEvent.keyDown(screen.getByLabelText(`3. ${STEPS[2]}`), { key: 'ArrowRight', altKey: true });
    expect(latest?.build?.order).toEqual([
      { id: 'a', indent: 0 },
      { id: 'b', indent: 0 },
      { id: 'c', indent: 1 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Сдать сборку' }));
    expect(latest?.build?.score).toBe(10);
    expect(latest?.self).toBe('knew');
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'passed' });
    expect(screen.getByText('Сборка: 10/10')).toBeInTheDocument();
    // оценка зафиксирована: повторно сдать и переставить нельзя, эталон открыт без штрафа
    expect(screen.queryByRole('button', { name: 'Сдать сборку' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Перетащить шаг/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Показать эталон' }));
    expect(screen.getByText('Эталонная сборка')).toBeInTheDocument();
  });

  it('marks wrong rows after submit and lowers the level for a distractor', () => {
    renderPanel();
    add(STEPS[0]);
    add('Отсортировать строку');
    add(STEPS[1]);
    add(STEPS[2]);
    fireEvent.click(screen.getByRole('button', { name: 'Сдать сборку' }));
    // 10 − 1 (вложенность) − 2 (лишний блок)
    expect(latest?.build?.score).toBe(7);
    expect(latest?.self).toBe('partial');
    expect(screen.getByLabelText(/Отсортировать строку, лишний шаг/)).toBeInTheDocument();
    expect(screen.getByLabelText(new RegExp(`${STEPS[2]}, не та вложенность`))).toBeInTheDocument();
  });

  it('removes a row back to the blocks with Delete', () => {
    renderPanel();
    add(STEPS[0]);
    fireEvent.keyDown(screen.getByLabelText(`1. ${STEPS[0]}`), { key: 'Delete' });
    expect(solutionRows()).toHaveLength(0);
    expect(screen.getByRole('button', { name: `Добавить в решение: ${STEPS[0]}` })).toBeInTheDocument();
  });

  it('peeking at the reference before submitting fails the question and locks the build', async () => {
    renderPanel({ answer: '', build: { order: [{ id: 'a', indent: 0 }] } });
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть эталон' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть' }));
    expect(latest?.revealed).toBe(true);
    expect(latest?.self).toBe('missed');
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'failed' });
    // пока диалог закрывается, остальная страница скрыта от скринридера
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сдать сборку' })).toBeDisabled());
    expect(screen.getByText('Подсмотрен эталон')).toBeInTheDocument();
  });
});

describe('BuildPanel with_text', () => {
  beforeEach(() => {
    setMastery.mockReset();
    reviewMutate.mockReset();
    latest = undefined;
  });

  const buildExactly = () => {
    add(STEPS[0]);
    add(STEPS[1]);
    add(STEPS[2]);
    fireEvent.keyDown(screen.getByLabelText(`3. ${STEPS[2]}`), { key: 'ArrowRight', altKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать сборку' }));
  };

  it('waits for both parts, then sets the level from the average of the build and the AI score', () => {
    renderPanel(undefined, withTextTask, aiOn);
    expect(screen.getByText('Объясните сложность')).toBeInTheDocument();
    // один эталон на всё задание: у текстовой части своей кнопки нет
    expect(screen.getAllByRole('button', { name: 'Подсмотреть эталон' })).toHaveLength(1);

    buildExactly();
    expect(latest?.build?.score).toBe(10);
    expect(latest?.self).toBeUndefined();
    expect(setMastery).not.toHaveBeenCalled();
    expect(screen.getByText('Сборка: 10/10, объяснение ещё не оценено')).toBeInTheDocument();
    // без итога эталон всё ещё стоит «Не прошёл»
    expect(screen.getByRole('button', { name: 'Подсмотреть эталон' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Ваше объяснение'), { target: { value: 'O(n) по времени и памяти' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));
    expect(reviewMutate).toHaveBeenCalledWith({ questionId: 'q1', answer: 'O(n) по времени и памяти' }, expect.anything());
    const { onSuccess } = reviewMutate.mock.calls[0][1];
    onSuccess({ score: 7, summary: 'ok', strengths: [], gaps: [], mistakes: [], improved_answer: '', follow_up: '' } as unknown as AIReview);

    // (10 + 7) / 2 = 8.5 → 8, «Прошёл»; оценка ИИ стала частью итога, а не уровнем вопроса
    return waitFor(() => {
      expect(latest?.self).toBe('knew');
      expect(latest?.textSelf).toBe('partial');
      expect(setMastery).toHaveBeenCalledTimes(1);
      expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'passed' });
      expect(screen.getByText('Итог: 8/10 (сборка 10, объяснение 7)')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Показать эталон' })).toBeInTheDocument();
    });
  });

  it('uses the self-assessment of the text when AI is off', async () => {
    renderPanel(undefined, withTextTask, aiOff);
    fireEvent.click(screen.getByRole('button', { name: /Частично/ }));
    expect(latest?.textSelf).toBe('partial');
    expect(latest?.self).toBeUndefined();
    expect(setMastery).not.toHaveBeenCalled();

    buildExactly();
    // (10 + 6) / 2 = 8
    await waitFor(() => expect(latest?.self).toBe('knew'));
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'passed' });
    expect(screen.getByText(/Сборка 10\/10 · объяснение 6\/10 \(своя оценка\)/)).toBeInTheDocument();

    // самооценку сняли — итога снова нет
    fireEvent.click(screen.getByRole('button', { name: /Частично/ }));
    expect(latest?.self).toBeUndefined();
    expect(setMastery).toHaveBeenLastCalledWith({ id: 'q1', level: null });
  });

  it('peeking before both parts are graded fails the whole question', async () => {
    renderPanel({ answer: '', withText: true, build: { order: [{ id: 'a', indent: 0 }], score: 9 } }, withTextTask, aiOn);
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть эталон' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть' }));
    expect(latest?.revealed).toBe(true);
    expect(latest?.self).toBe('missed');
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'failed' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сдать ответ' })).toBeDisabled());
  });
});

const schemaTask: ConstructorTask = {
  kind: 'schema',
  prompt: 'Разложите поля по таблицам',
  tables: ['users', 'posts'],
  pieces: [
    { id: 'uid', text: 'user_id' },
    { id: 'u1', text: 'id' },
    { id: 'x', text: 'user_email' },
    { id: 'e', text: 'email' },
    { id: 'p1', text: 'id' },
  ],
  mode: 'replace',
};
const schemaAnswer: ContentBlock[] = [
  { type: 'paragraph', data: { text: 'Суть' } },
  {
    type: 'constructor',
    data: {
      kind: 'schema',
      schema: [
        { name: 'users', fields: [{ name: 'id' }, { name: 'email' }] },
        { name: 'posts', fields: [{ name: 'id' }, { name: 'user_id', ref: 'users' }] },
      ],
    },
  },
];

/** Поле из списка — в таблицу через меню (как тап на телефоне). */
const put = (text: string, table: string) => {
  fireEvent.click(screen.getAllByRole('button', { name: `Поле ${text}: выбрать таблицу` })[0]);
  fireEvent.click(screen.getByRole('menuitem', { name: table }));
};
const tableFields = (table: string) => within(screen.getByRole('group', { name: `Таблица ${table}` })).queryAllByRole('listitem');

describe('BuildPanel schema', () => {
  beforeEach(() => {
    setMastery.mockReset();
    latest = undefined;
  });

  it('lays out fields by tables, marks the foreign key and grades the schema without AI', () => {
    renderPanel(undefined, schemaTask, undefined, schemaAnswer);
    expect(screen.getByText('Балл посчитается по эталону сразу после сдачи схемы.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Как раскладывать' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сдать схему' })).toBeDisabled();

    put('id', 'users');
    put('email', 'users');
    put('id', 'posts');
    put('user_id', 'posts');
    expect(tableFields('users')).toHaveLength(2);
    expect(tableFields('posts')).toHaveLength(2);
    expect(screen.getByText('Поле «user_id» — в таблице posts')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Внешний ключ поля user_id'), { target: { value: 'users' } });
    expect(latest?.build?.fields).toContainEqual({ id: 'uid', table: 'posts', ref: 'users' });

    fireEvent.click(screen.getByRole('button', { name: 'Сдать схему' }));
    expect(latest?.build?.score).toBe(10);
    expect(latest?.self).toBe('knew');
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'passed' });
    expect(screen.getByText('Поля на месте 4 из 4 · ключи 1 из 1')).toBeInTheDocument();
    expect(screen.getByText('Схема: 10/10')).toBeInTheDocument();
    // после сдачи схема только для чтения
    expect(screen.queryByLabelText('Внешний ключ поля user_id')).not.toBeInTheDocument();
  });

  it('marks a misplaced field, a distractor and a missing key', () => {
    renderPanel(undefined, schemaTask, undefined, schemaAnswer);
    put('id', 'users');
    put('id', 'posts');
    put('user_id', 'posts');
    put('email', 'posts');
    put('user_email', 'users');

    fireEvent.click(screen.getByRole('button', { name: 'Сдать схему' }));
    // поля: 3 из 4 + ключи 0 из 1 → 6, минус 2 за лишнее поле
    expect(latest?.build?.score).toBe(4);
    expect(latest?.build?.missing).toEqual(['users.email']);
    expect(setMastery).toHaveBeenCalledWith({ id: 'q1', level: 'failed' });
    expect(screen.getByText('не в той таблице')).toBeInTheDocument();
    expect(screen.getByText('лишнее поле')).toBeInTheDocument();
    expect(screen.getByText('не отмечен внешний ключ')).toBeInTheDocument();
  });

  it('moves a field to another table and back to the pool with Delete', () => {
    renderPanel(undefined, schemaTask, undefined, schemaAnswer);
    put('email', 'posts');
    fireEvent.click(screen.getByRole('button', { name: 'Перенести в другую таблицу' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'users' }));
    expect(latest?.build?.fields).toEqual([{ id: 'e', table: 'users' }]);

    fireEvent.keyDown(screen.getByLabelText('email'), { key: 'Delete' });
    expect(latest?.build?.fields).toEqual([]);
    expect(screen.getByRole('button', { name: 'Поле email: выбрать таблицу' })).toBeInTheDocument();
  });
});
