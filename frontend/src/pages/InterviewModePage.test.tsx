import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../context/auth-context';
import type { AuthContextType } from '../context/auth-context';
import { ThemeProvider } from '../context/ThemeContext';
import { darkTheme } from '../theme/muiTheme';
import { TestQueryProvider } from '../test/TestQueryProvider';
import { InterviewModePage } from './InterviewModePage';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

/** Сохранённые через PUT /mastery уровни: questionId -> level. */
const masteryLog = () => {
  const saved: [string, string | null][] = [];
  const handler = http.put(`${BASE}/questions/:id/mastery`, async ({ params, request }) => {
    const { level } = (await request.json()) as { level: string | null };
    saved.push([String(params.id), level]);
    return HttpResponse.json({ question_id: params.id, level });
  });
  return { saved, handler };
};
afterAll(() => server.close());

const auth = { isAuthenticated: true, isLoading: false, user: { id: 'u' } } as unknown as AuthContextType;
const text = (t: string) => [{ type: 'paragraph', data: { text: t } }];
const light = (id: string, n: number, withContent = true) => ({
  id,
  title: `Title ${n}`,
  slug: `t-${n}`,
  difficulty: 'easy',
  is_published: true,
  ...(withContent ? { content: text(`Question body ${n}`) } : {}),
});

const renderPage = (path: string) =>
  render(
    <TestQueryProvider>
      <AuthContext.Provider value={auth}>
        <ThemeProvider>
          <MuiThemeProvider theme={darkTheme}>
            <MemoryRouter initialEntries={[path]}>
              <Routes>
                <Route path="/companies/:companyId/interview/:questionIndex" element={<InterviewModePage />} />
              </Routes>
            </MemoryRouter>
          </MuiThemeProvider>
        </ThemeProvider>
      </AuthContext.Provider>
    </TestQueryProvider>,
  );

describe('InterviewModePage', () => {
  it('loads content via include=content in pages of <=100 and fetches answers lazily by id', async () => {
    const listCalls: URL[] = [];
    const detailCalls: string[] = [];
    const all = Array.from({ length: 150 }, (_, i) => light(`q${i}`, i));
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/companies/c1/questions`, ({ request }) => {
        const url = new URL(request.url);
        listCalls.push(url);
        const page = Number(url.searchParams.get('page_number'));
        const limit = Number(url.searchParams.get('limit'));
        return HttpResponse.json({ items: all.slice((page - 1) * limit, page * limit), total: all.length });
      }),
      http.get(`${BASE}/questions/:id`, ({ params }) => {
        detailCalls.push(String(params.id));
        return HttpResponse.json({ ...light(String(params.id), 0, false), answers: [{ id: 'a', question_id: String(params.id), content: text(`Answer for ${params.id}`) }] });
      }),
    );
    renderPage('/companies/c1/interview/0');

    expect(await screen.findByText('Question body 0')).toBeInTheDocument();
    expect(listCalls).toHaveLength(2);
    for (const u of listCalls) {
      expect(u.searchParams.get('include')).toBe('content');
      expect(Number(u.searchParams.get('limit'))).toBeLessThanOrEqual(100);
    }
    // эталон до ответа — «сдаться»: сначала подтверждение
    fireEvent.click(screen.getByRole('button', { name: 'Подсмотреть эталон' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Подсмотреть' }));
    expect(await screen.findByText('Answer for q0')).toBeInTheDocument();
    // следующая карточка прогрета заранее
    await waitFor(() => expect(detailCalls).toContain('q1'));
  });

  it('setup builds a plan from the filters and starts with the first unfinished question', async () => {
    const mastery = masteryLog();
    server.use(
      mastery.handler,
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: ['q0', 'q1'], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: false, model: null, daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/companies/c1/questions`, () =>
        HttpResponse.json({ items: [light('q0', 0), light('q1', 1), light('q2', 2), light('q3', 3)], total: 4 }),
      ),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
    );
    renderPage('/companies/c1/interview/setup');
    expect(await screen.findByText('Пробное собеседование')).toBeInTheDocument();
    expect(await screen.findByText(/ИИ-проверка не настроена/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'По списку' }));
    expect(screen.getByText('2 вопроса из 2 подходящих')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Начать' }));
    expect(await screen.findByText('Question body 2')).toBeInTheDocument();
    expect(screen.getByText('Вопрос 1 из 2')).toBeInTheDocument();
    // без ИИ кнопки проверки нет, самооценка доступна
    expect(screen.queryByRole('button', { name: 'Сдать ответ' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Не прошёл' }));
    // самооценка сразу попадает в прогресс как степень знания
    await waitFor(() => expect(mastery.saved).toEqual([['q2', 'failed']]));
    fireEvent.click(screen.getByRole('button', { name: 'Далее' }));
    expect(await screen.findByText('Question body 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Итоги' }));
    expect(await screen.findByText('Итоги собеседования')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить слабые (2)' })).toBeInTheDocument();
  });

  it('sends the typed answer to the AI and shows the score, gaps and follow-up', async () => {
    const posted: unknown[] = [];
    const mastery = masteryLog();
    server.use(
      mastery.handler,
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 4 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
      http.post(`${BASE}/questions/q0/ai-review`, async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({
          review_id: 'r1',
          score: 6,
          summary: 'Основа верна',
          strengths: ['Назван GIL'],
          gaps: ['Нет про asyncio'],
          mistakes: [],
          improved_answer: 'Лучше так',
          follow_up: 'А что с multiprocessing?',
          model: 'm',
          used_today: 5,
          daily_limit: 30,
        });
      }),
    );
    renderPage('/companies/c1/interview/0');
    expect(await screen.findByText('Проверок сегодня: 26 из 30')).toBeInTheDocument();
    const check = screen.getByRole('button', { name: 'Сдать ответ' });
    expect(check).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: '  Потоки и GIL  ' } });
    fireEvent.click(check);
    expect(await screen.findByText('Нет про asyncio')).toBeInTheDocument();
    expect(posted).toEqual([{ answer: 'Потоки и GIL' }]);
    // уточнение интервьюера — с полем для ответа
    expect(screen.getByRole('region', { name: 'Уточняющие вопросы' })).toHaveTextContent('1. А что с multiprocessing?');
    expect(screen.getAllByLabelText('Оценка 6 из 10').length).toBeGreaterThan(0);
    expect(screen.getByText('Проверок сегодня: 25 из 30')).toBeInTheDocument();
    // оценка 6 из 10 — уровень «Частично» ставит ИИ, сам кандидат его не выбирает
    await waitFor(() => expect(mastery.saved).toEqual([['q0', 'partial']]));
    expect(screen.getByText('Оценка ИИ: 6/10')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Шкала оценки' }).querySelector('[aria-current="true"]')).toHaveTextContent('Частично');
    expect(screen.queryByRole('group', { name: 'Своя оценка ответа' })).not.toBeInTheDocument();
    // правка ответа после проверки помечает оценку как устаревшую
    fireEvent.change(screen.getByLabelText('Ваш ответ'), { target: { value: 'Потоки, GIL и asyncio' } });
    expect(screen.getByText(/оценка относится к прошлой версии/)).toBeInTheDocument();
  });

  it('asks follow-up questions after the review and folds their scores into the final one', async () => {
    const followUps: unknown[] = [];
    const mastery = masteryLog();
    server.use(
      mastery.handler,
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
      http.post(`${BASE}/questions/q0/ai-review`, () =>
        HttpResponse.json({
          review_id: 'r1',
          score: 8,
          summary: 'Хорошо',
          strengths: [],
          gaps: [],
          mistakes: [],
          improved_answer: '',
          follow_up: 'А если данных в 100 раз больше?',
          model: 'm',
          used_today: 1,
          daily_limit: 30,
        }),
      ),
      http.post(`${BASE}/ai-reviews/r1/follow-up`, async ({ request }) => {
        const body = (await request.json()) as { answer: string | null; history: string[] };
        followUps.push(body);
        if (body.answer === null) {
          return HttpResponse.json({
            follow_up_id: 'f2', score: 0, comment: 'Без ответа', next_follow_up: null, final_score: 5,
            follow_ups: [{ question: 'А если данных в 100 раз больше?', score: 4, skipped: false }, { question: 'Почему не хеш-таблица?', score: 0, skipped: true }],
          });
        }
        return HttpResponse.json({
          follow_up_id: 'f1', score: 4, comment: 'Про шардирование не сказано', next_follow_up: 'Почему не хеш-таблица?', final_score: 7,
          follow_ups: [{ question: 'А если данных в 100 раз больше?', score: 4, skipped: false }],
        });
      }),
    );
    renderPage('/companies/c1/interview/0');
    fireEvent.change(await screen.findByLabelText('Ваш ответ'), { target: { value: 'B-дерево' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сдать ответ' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));

    const thread = await screen.findByRole('region', { name: 'Уточняющие вопросы' });
    expect(thread).toHaveTextContent('1. А если данных в 100 раз больше?');
    // пока уточнение ждёт ответа, эталон закрыт
    expect(screen.getByRole('button', { name: 'Показать эталон' })).toBeDisabled();
    await waitFor(() => expect(mastery.saved).toEqual([['q0', 'passed']]));

    fireEvent.change(screen.getByLabelText('Ответ на уточнение'), { target: { value: ' Шардировать по ключу ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ответить' }));
    expect(await screen.findByText('Про шардирование не сказано')).toBeInTheDocument();
    expect(followUps).toEqual([{ answer: 'Шардировать по ключу', history: ['B-дерево'] }]);
    // (2·8 + 4) / 3 = 6.67 → 7: уровень опускается до «Частично»
    expect(thread).toHaveTextContent('Итог по вопросу: 7/10');
    expect(screen.getByText('Итог с уточнениями: 7/10 (ответ 8, уточнения 4)')).toBeInTheDocument();
    await waitFor(() => expect(mastery.saved.at(-1)).toEqual(['q0', 'partial']));

    expect(thread).toHaveTextContent('2. Почему не хеш-таблица?');
    fireEvent.click(screen.getByRole('button', { name: 'Не знаю' }));
    await waitFor(() => expect(thread).toHaveTextContent('Итог по вопросу: 5/10'));
    expect(followUps.at(-1)).toEqual({ answer: null, history: ['B-дерево', 'Шардировать по ключу'] });
    expect(screen.queryByLabelText('Ответ на уточнение')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Показать эталон' })).toBeEnabled();
    expect(screen.getAllByLabelText('Оценка 5 из 10').length).toBeGreaterThan(0);
  });

  it('keeps the follow-up only as a hint when follow-ups are switched off in setup', async () => {
    window.localStorage.setItem(
      'interview:v1:c1',
      JSON.stringify({ v: 1, ids: ['q0'], startedAt: 0, options: { count: 1, order: 'sequential', difficulty: '', onlyNew: false, followUps: false }, results: {} }),
    );
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
      http.post(`${BASE}/questions/q0/ai-review`, () =>
        HttpResponse.json({
          review_id: 'r1', score: 8, summary: 'Хорошо', strengths: [], gaps: [], mistakes: [], improved_answer: '',
          follow_up: 'А если данных в 100 раз больше?', model: 'm', used_today: 1, daily_limit: 30,
        }),
      ),
    );
    renderPage('/companies/c1/interview/0');
    fireEvent.change(await screen.findByLabelText('Ваш ответ'), { target: { value: 'B-дерево' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сдать ответ' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));
    expect(await screen.findByText('А если данных в 100 раз больше?')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Уточняющие вопросы' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Показать эталон' })).toBeEnabled();
  });

  it('shows the server message when the AI limit is exhausted', async () => {
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: true, model: 'm', daily_limit: 30, used_today: 29 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
      http.post(`${BASE}/questions/q0/ai-review`, () => HttpResponse.json({ detail: 'Лимит ИИ-проверок на сегодня исчерпан (30).', code: 'ai_limit' }, { status: 429 })),
    );
    renderPage('/companies/c1/interview/0');
    fireEvent.change(await screen.findByLabelText('Ваш ответ'), { target: { value: 'ответ' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Сдать ответ' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Сдать ответ' }));
    expect(await screen.findByText('Лимит ИИ-проверок на сегодня исчерпан (30).')).toBeInTheDocument();
  });

  it('dictates the answer with the browser speech recognition and appends it to the typed text', async () => {
    const instances: FakeRecognition[] = [];
    class FakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => this.onend?.());
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
      say(transcript: string, isFinal: boolean) {
        const result = Object.assign([{ transcript }], { isFinal });
        this.onresult?.({ resultIndex: 0, results: [result] });
      }
    }
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: false, model: null, daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
    );
    renderPage('/companies/c1/interview/0');
    const field = await screen.findByLabelText('Ваш ответ');
    fireEvent.change(field, { target: { value: 'GIL —' } });
    fireEvent.click(screen.getByRole('button', { name: 'Надиктовать' }));

    const [rec] = instances;
    expect(rec.lang).toBe('ru-RU');
    expect(rec.start).toHaveBeenCalled();
    rec.say('это блокировка', false);
    expect(await screen.findByText('это блокировка')).toBeInTheDocument();
    rec.say('это блокировка интерпретатора', true);
    await waitFor(() => expect(field).toHaveValue('GIL — это блокировка интерпретатора'));

    fireEvent.click(screen.getByRole('button', { name: 'Остановить запись' }));
    expect(rec.stop).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Надиктовать' })).toBeInTheDocument();
  });

  it('explains a denied microphone', async () => {
    const instances: { onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }[] = [];
    vi.stubGlobal(
      'webkitSpeechRecognition',
      class {
        onerror: ((e: { error: string }) => void) | null = null;
        onend: (() => void) | null = null;
        onresult = null;
        start = vi.fn();
        stop = vi.fn();
        abort = vi.fn();
        constructor() {
          instances.push(this);
        }
      },
    );
    server.use(
      http.get(`${BASE}/me/progress`, () => HttpResponse.json({ completed_ids: [], favorite_ids: [] })),
      http.get(`${BASE}/me/ai-review/status`, () => HttpResponse.json({ enabled: false, model: null, daily_limit: 30, used_today: 0 })),
      http.get(`${BASE}/companies/c1/questions`, () => HttpResponse.json({ items: [light('q0', 0)], total: 1 })),
      http.get(`${BASE}/questions/:id`, ({ params }) => HttpResponse.json({ ...light(String(params.id), 0, false), answers: [] })),
    );
    renderPage('/companies/c1/interview/0');
    fireEvent.click(await screen.findByRole('button', { name: 'Надиктовать' }));
    instances[0].onerror?.({ error: 'not-allowed' });
    instances[0].onend?.();
    expect(await screen.findByText(/не дал доступ к микрофону/)).toBeInTheDocument();
  });
});
