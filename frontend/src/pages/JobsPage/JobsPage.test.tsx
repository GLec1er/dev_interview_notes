import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';
import type { Access } from '../../types';
import type { Application, JobDetail, JobListItem, JobPrepare, JobsAdminOverview, JobSource, Resume } from '../../types/jobs';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();
beforeAll(() => server.listen());
beforeEach(() => sessionStorage.clear());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const admin = { id: 'u1', email: 'a@b.c', first_name: 'A', last_name: 'B', is_admin: true, is_active: true };
const access: Access = { features: ['jobs.feed', 'jobs.queue'], limits: {}, subscription: null, can_purchase: false, jobs_mode: 'admin' };
const POSTING = '11111111-2222-4333-8444-555555555555';
const APP = '21111111-2222-4333-8444-555555555555';

const job: JobListItem = {
  id: POSTING,
  company: 'Anthropic',
  title: 'Senior Python Engineer',
  location: 'London',
  regions: ['eu'],
  countries: ['GB'],
  workplace: 'hybrid',
  remote: false,
  score: 62,
  score_parts: [
    { label: 'Python в названии', points: 15 },
    { label: 'Senior', points: 8 },
    { label: 'Python', points: 12 },
  ],
  matched: ['python'],
  warnings: [],
  role_group: 'python',
  compensation: [],
  visa: 'yes',
  relocation: 'unknown',
  url: 'https://job-boards.greenhouse.io/anthropic/jobs/1',
  apply_url: 'https://job-boards.greenhouse.io/anthropic/jobs/1#app',
  platform: 'greenhouse',
  first_seen_at: '2026-12-05T08:00:00Z',
  is_new: true,
  closed: false,
  hidden: false,
  match: { percent: 75, matched: ['python', 'postgresql', 'docker'], missing: ['kafka'] },
  application_id: null,
  stage: null,
};

const COUNTRIES = [
  { country: 'US', count: 30 },
  { country: 'GB', count: 1 },
];
const page = (items: JobListItem[], total = items.length) => ({ items, total, countries: COUNTRIES, without_country: 2 });

const application = (stage: Application['stage']): Application => ({
  id: APP,
  posting_id: POSTING,
  resume_id: null,
  url: job.url,
  apply_url: job.apply_url,
  company: job.company,
  title: job.title,
  location: job.location,
  stage,
  queued_on: '2026-12-05',
  applied_on: stage === 'applied' ? '2026-12-05' : null,
  next_contact_on: null,
  notes: '',
  letter_subject: '',
  letter: '',
  history: [{ stage: 'queued', at: '2026-12-05T08:00:00Z' }],
  created_at: '2026-12-05T08:00:00Z',
  updated_at: '2026-12-05T08:00:00Z',
  posting_closed: false,
  score: 62,
  match: null,
});

const EMPTY_PROFILE = { countries: [], regions: [], workplace: [], roles: [] };
const resume: Resume = {
  id: '31111111-2222-4333-8444-555555555555',
  title: 'Backend EN',
  text: 'Python, FastAPI, PostgreSQL',
  skills: ['python', 'fastapi', 'postgresql'],
  is_primary: true,
  created_at: '2026-12-05T08:00:00Z',
  updated_at: '2026-12-05T08:00:00Z',
};

const base = () => [
  http.get(`${BASE}/auth/me`, () => HttpResponse.json(admin)),
  http.get(`${BASE}/me/access`, () => HttpResponse.json(access)),
  http.get(`${BASE}/jobs/meta`, () =>
    HttpResponse.json({
      total_open: 1,
      companies: [{ company: 'Anthropic', count: 1 }],
      currencies: [{ currency: 'EUR', count: 3 }],
      last_collected_at: '2026-12-05T08:00:00Z',
      has_resume: true,
    }),
  ),
  http.get(`${BASE}/jobs/searches`, () => HttpResponse.json([])),
  http.get(`${BASE}/jobs/profile`, () => HttpResponse.json({ ...EMPTY_PROFILE, onboarded: true, updated_at: '2026-12-05T08:00:00Z' })),
  http.get(`${BASE}/jobs/preferences`, () =>
    HttpResponse.json({ auto_queue: false, search_id: null, last_auto_fill_on: null }),
  ),
];

const RESUME_ID = '31111111-2222-4333-8444-555555555555';
const detail: JobDetail = {
  ...job,
  description: 'Requirements:\n- Python\n- Kubernetes in production',
  listing_url: null,
  posted: null,
  skills: ['python', 'kubernetes'],
  role_evidence: [],
  mobility: {
    relocation: 'unknown',
    visa: 'yes',
    work_authorization_required: 'unknown',
    citizenship_required: 'unknown',
    evidence: [],
    russia_note: null,
  },
  resumes: [
    {
      resume_id: RESUME_ID,
      title: 'Backend EN',
      is_primary: true,
      percent: 50,
      matched: ['python'],
      missing: ['kubernetes'],
    },
  ],
  last_seen_at: '2026-12-05T08:00:00Z',
  source_company: 'Anthropic',
};

const prepare: JobPrepare = {
  resume: { id: RESUME_ID, title: 'Backend EN' },
  best_resume_id: RESUME_ID,
  requirements: [
    {
      requirement: 'Python',
      kind: 'found',
      evidence: ['Built Python services'],
      labels: ['Python'],
      gaps: [],
      min_years: 0,
      has_duration: false,
    },
    {
      requirement: 'Kubernetes in production',
      kind: 'missing',
      evidence: [],
      labels: [],
      gaps: ['Kubernetes'],
      min_years: 0,
      has_duration: false,
    },
  ],
  resume_verdict: {
    tone: 'partial',
    label: 'Частичное совпадение',
    note: 'Backend EN · 1 подтверждено',
  },
  hiring: { tone: 'partial', label: 'Указана визовая поддержка', note: 'We sponsor visas' },
  scope: { label: 'География по объявлению', quote: 'London' },
  countries: ['Великобритания'],
  advice: [
    {
      requirement: 'Kubernetes in production',
      action: 'Если есть опыт с Kubernetes, добавьте проект.',
    },
  ],
  proof: ['Built Python services'],
  letter: { subject: 'Application for Senior Python Engineer', body: 'Hi Anthropic hiring team' },
  letter_saved: false,
  email: 'jobs@anthropic.example',
  tailor: [],
  plan: {
    track: 'Python Backend и API',
    evidence: 'Пример API',
    published: {
      scope: 'Engineering',
      stages: ['Recruiter call', 'Onsite'],
      url: 'https://anthropic.example/interviews',
    },
    steps: [{ title: 'Скрининг', question: 'Расскажи о себе', check: 'Один результат' }],
    topics: [{ topic: 'Kubernetes', question: 'Ошибки 5xx', check: 'Откат', search: 'Kubernetes' }],
    links: {
      levels_url: 'https://www.levels.fyi/x',
      levels_embed: true,
      h1b_url: 'https://www.google.com/search?q=h1b',
    },
    company: { id: '51111111-2222-4333-8444-555555555555', name: 'Anthropic', questions: 4 },
  },
  ai: { enabled: true, used_today: 0, daily_limit: 10 },
};

describe('JobsPage', () => {
  it('shows the feed, passes filters as repeated params and queues a job', async () => {
    const feedUrls: string[] = [];
    let body: unknown = null;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs`, ({ request }) => {
        feedUrls.push(request.url);
        const offset = new URL(request.url).searchParams.get('offset');
        const item = body ? { ...job, application_id: APP, stage: 'queued' as const } : job;
        return HttpResponse.json(page([{ ...item, title: offset === '20' ? 'Second page job' : job.title }], 45));
      }),
      http.post(`${BASE}/jobs/applications`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(application('queued'), { status: 201 });
      }),
    );
    renderRoutes('/jobs');

    const card = await screen.findByRole('article', { name: 'Senior Python Engineer — Anthropic' });
    // По умолчанию — подбор и сортировка по совпадению с резюме
    expect(feedUrls[0]).toMatch(/personal=true/);
    expect(feedUrls[0]).toMatch(/sort=match/);
    expect(screen.getByRole('status', { name: 'Подбор' })).toHaveTextContent('Сверху — вакансии, которые лучше всего совпадают с вашим резюме.');
    expect(within(card).getByLabelText('score 62')).toBeInTheDocument();
    // Вся карточка ведёт на страницу вакансии через ссылку заголовка
    expect(within(card).getByRole('link', { name: job.title })).toHaveAttribute('href', `/jobs/postings/${job.id}`);
    expect(within(card).getByText('Резюме 75%')).toBeInTheDocument();
    // Почему в подборке: слагаемые score
    expect(within(card).getByText('Python в названии')).toBeInTheDocument();
    expect(within(card).getByText('+15')).toBeInTheDocument();
    expect(screen.getByText('45 вакансий из 1 подходят под фильтры')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Откликнуться/ })).toHaveAttribute('href', job.apply_url);

    fireEvent.click(within(card).getByRole('button', { name: 'В очередь' }));
    await waitFor(() => expect(body).toEqual({ posting_id: POSTING, stage: 'queued' }));
    expect(await within(card).findByText(/В очереди/)).toBeInTheDocument();

    // Страницы вместо «Показать ещё»
    fireEvent.click(screen.getByRole('button', { name: 'Страница 2' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/offset=20/));
    expect(await screen.findByRole('article', { name: /Second page job/ })).toBeInTheDocument();

    // Страны: чип под картой и сама карта; фильтр сбрасывает страницу на первую
    fireEvent.click(screen.getByRole('button', { name: 'Великобритания · 1' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/countries=GB/));
    expect(feedUrls.at(-1)).toMatch(/offset=0/);
    const usa = await screen.findByRole('button', { name: 'США: 30 вакансий' });
    fireEvent.click(usa);
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/countries=GB&countries=US/));

    // Редкие фильтры спрятаны в «Ещё фильтры»
    fireEvent.click(screen.getByRole('button', { name: 'Ещё фильтры' }));
    fireEvent.mouseDown(await screen.findByRole('combobox', { name: 'Регион' }));
    fireEvent.click(await screen.findByRole('option', { name: /Европа/ }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/regions=eu/));
  });

  it('marks a queued job as sent and moves it to the tracker', async () => {
    let stage: Application['stage'] = 'queued';
    let patch: unknown = null;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs/queue`, () =>
        HttpResponse.json({ limit: 10, used_today: 1, items: stage === 'queued' ? [application('queued')] : [] }),
      ),
      http.patch(`${BASE}/jobs/applications/${APP}`, async ({ request }) => {
        patch = await request.json();
        stage = 'applied';
        return HttpResponse.json(application('applied'));
      }),
    );
    renderRoutes('/jobs/queue');

    expect(await screen.findByText('Сегодня взято 1 из 10')).toBeInTheDocument();
    const item = await screen.findByRole('article', { name: job.title });
    expect(within(item).getByRole('link', { name: /Открыть форму/ })).toHaveAttribute('href', job.apply_url);
    fireEvent.click(within(item).getByRole('button', { name: 'Я отправил' }));
    await waitFor(() => expect(patch).toEqual({ stage: 'applied' }));
    expect(await screen.findByText('Очередь пуста')).toBeInTheDocument();
  });

  it('creates the first resume version', async () => {
    const resumes: Resume[] = [];
    server.use(
      ...base(),
      http.get(`${BASE}/jobs/resumes`, () => HttpResponse.json(resumes)),
      http.post(`${BASE}/jobs/resumes`, async ({ request }) => {
        const data = (await request.json()) as { title: string; text: string };
        const created: Resume = {
          id: '31111111-2222-4333-8444-555555555555',
          ...data,
          skills: ['python'],
          is_primary: true,
          created_at: '2026-12-05T08:00:00Z',
          updated_at: '2026-12-05T08:00:00Z',
        };
        resumes.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    renderRoutes('/jobs/resume');

    expect(await screen.findByText('Резюме ещё нет')).toBeInTheDocument();
    expect(screen.getByText(/Перетащите резюме в PDF/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Название версии'), { target: { value: 'Backend EN' } });
    fireEvent.change(screen.getByLabelText('Текст резюме'), { target: { value: 'Python developer, 6 years' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByRole('button', { name: /Backend EN/ })).toBeInTheDocument();
    expect(screen.getByText(/Основное/)).toBeInTheDocument();
  });

  it('reads a dropped PDF resume into the editor', async () => {
    let uploaded = false;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs/resumes`, () => HttpResponse.json([])),
      http.post(`${BASE}/jobs/resumes/import`, () => {
        uploaded = true;
        return HttpResponse.json({ title: 'cv', text: 'Python developer from PDF', pages: 2 });
      }),
    );
    renderRoutes('/jobs/resume');
    const zone = (await screen.findByText(/Перетащите резюме в PDF/)).closest('label') as HTMLElement;
    const file = new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' });
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    await waitFor(() => expect(uploaded).toBe(true));
    expect(await screen.findByDisplayValue('Python developer from PDF')).toBeInTheDocument();
    expect(screen.getByLabelText('Название версии')).toHaveValue('cv');
    expect(screen.getByText(/Текст из PDF \(2 стр\.\)/)).toBeInTheDocument();
  });

  it('lets the admin start a collection run and toggle a source', async () => {
    let started: unknown = null;
    let toggled: unknown = null;
    const source: JobSource = {
      id: 7,
      platform: 'greenhouse',
      slug: 'anthropic',
      company: 'Anthropic',
      catalog: 'AI',
      careers_url: null,
      note: null,
      enabled: true,
      origin: 'seed',
      last_status: 'error',
      last_error: 'timeout',
      moved_to: null,
      last_checked_at: '2026-12-05T08:00:00Z',
      last_ok_at: null,
      jobs_count: 0,
    };
    const overview: JobsAdminOverview = {
      platforms: ['greenhouse', 'lever', 'manual'],
      sources_total: 1,
      sources_enabled: 1,
      sources_failing: 1,
      postings_open: 12,
      interval_hours: 12,
      next_scheduled_at: null,
      runs: [],
    };
    server.use(
      http.get(`${BASE}/auth/me`, () => HttpResponse.json(admin)),
      http.get(`${BASE}/admin/jobs`, () => HttpResponse.json(overview)),
      http.get(`${BASE}/admin/jobs/sources`, () => HttpResponse.json([source])),
      http.post(`${BASE}/admin/jobs/runs`, async ({ request }) => {
        started = await request.json();
        return HttpResponse.json(
          { id: '41111111-2222-4333-8444-555555555555', trigger: 'manual', status: 'queued', source_ids: null, stats: {}, error: null, created_at: '2026-12-05T08:00:00Z', started_at: null, finished_at: null },
          { status: 201 },
        );
      }),
      http.patch(`${BASE}/admin/jobs/sources/7`, async ({ request }) => {
        toggled = await request.json();
        return HttpResponse.json({ ...source, enabled: false });
      }),
    );
    renderRoutes('/admin/jobs');

    expect(await screen.findByText(/Источников включено 1 из 1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Собрать всё' }));
    await waitFor(() => expect(started).toEqual({ source_ids: null }));

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Собирать Anthropic' }));
    await waitFor(() => expect(toggled).toEqual({ enabled: false }));
  });

  it('switches to the relocation view, applies a preset and saves a search', async () => {
    const feedUrls: string[] = [];
    let saved: unknown = null;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs`, ({ request }) => {
        feedUrls.push(request.url);
        return HttpResponse.json(page([job]));
      }),
      http.post(`${BASE}/jobs/searches`, async ({ request }) => {
        saved = await request.json();
        return HttpResponse.json(
          {
            id: '61111111-2222-4333-8444-555555555555',
            created_at: '2026-12-05T08:00:00Z',
            ...(saved as object),
          },
          { status: 201 },
        );
      }),
    );
    renderRoutes('/jobs');
    await screen.findByRole('article', { name: 'Senior Python Engineer — Anthropic' });

    fireEvent.click(screen.getByRole('button', { name: 'Ещё фильтры' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Для переезда' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/view=move/));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Поддержка' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Визовая' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/move_axis=visa/));

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Сохранённый поиск' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Валютная удалёнка' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/view=fx/));
    expect(feedUrls.at(-1)).not.toMatch(/move_axis/);
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Валюта' }));
    fireEvent.click(await screen.findByRole('option', { name: 'EUR (3)' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/currency=EUR/));

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить поиск' }));
    fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Евро' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() =>
      expect(saved).toMatchObject({
        name: 'Евро',
        // готовый поиск — вся лента, без подбора
        filters: { view: 'fx', currency: 'EUR', move_axis: null, personal: false },
      }),
    );
  });

  it('prepares an application: requirements, interview links and an AI letter saved to the tracker', async () => {
    let aiBody: unknown = null;
    let created: unknown = null;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs/postings/${POSTING}`, () => HttpResponse.json(detail)),
      http.get(`${BASE}/jobs/postings/${POSTING}/prepare`, () => HttpResponse.json(prepare)),
      http.post(`${BASE}/jobs/postings/${POSTING}/letter-ai`, async ({ request }) => {
        aiBody = await request.json();
        return HttpResponse.json({
          subject: 'AI subject',
          body: 'AI body text',
          used_today: 1,
          daily_limit: 10,
        });
      }),
      http.post(`${BASE}/jobs/applications`, async ({ request }) => {
        created = await request.json();
        return HttpResponse.json(application('planned'), { status: 201 });
      }),
    );
    renderRoutes(`/jobs/postings/${POSTING}`);

    const panel = await screen.findByRole('region', { name: 'Подготовка отклика' });
    // Шапка: заголовок, score и совпадение с резюме; описание разобрано на заголовок и список
    expect(screen.getByRole('heading', { name: detail.title, level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'score 62' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'резюме 75%' })).toBeInTheDocument();
    const about = screen.getByRole('region', { name: 'О вакансии' });
    expect(within(about).getByRole('heading', { name: 'Requirements' })).toBeInTheDocument();
    expect(within(about).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Python', 'Kubernetes in production']);
    expect(
      within(panel).getByText('Kubernetes in production', { selector: 'p' }),
    ).toBeInTheDocument();
    expect(within(panel).getByText('Нет в резюме')).toBeInTheDocument();
    expect(within(panel).getByText('Указана визовая поддержка')).toBeInTheDocument();

    const interview = screen.getByRole('region', { name: /Подготовка к собеседованию/ });
    expect(within(interview).getByText('Recruiter call')).toBeInTheDocument();
    expect(within(interview).getByRole('link', { name: 'Вопросы по теме' })).toHaveAttribute(
      'href',
      '/questions?q=Kubernetes',
    );
    expect(within(interview).getByRole('link', { name: 'Вопросы Anthropic (4)' })).toHaveAttribute(
      'href',
      '/companies/51111111-2222-4333-8444-555555555555/questions',
    );

    fireEvent.click(within(panel).getByRole('button', { name: 'Письмо работодателю' }));
    const dialog = await screen.findByRole('dialog', { name: 'Письмо работодателю' });
    expect(within(dialog).getByText('jobs@anthropic.example')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Тема')).toHaveValue(
      'Application for Senior Python Engineer',
    );
    fireEvent.change(within(dialog).getByLabelText(/Пожелания/), { target: { value: 'короче' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Улучшить с ИИ' }));
    await waitFor(() => expect(within(dialog).getByLabelText('Тема')).toHaveValue('AI subject'));
    expect(aiBody).toEqual({ resume_id: RESUME_ID, notes: 'короче' });
    expect(within(dialog).getByRole('link', { name: 'Открыть в почте' })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:jobs@anthropic.example?subject=AI%20subject'),
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Сохранить в трекер' }));
    await waitFor(() =>
      expect(created).toEqual({
        posting_id: POSTING,
        stage: 'planned',
        resume_id: RESUME_ID,
        letter_subject: 'AI subject',
        letter: 'AI body text',
      }),
    );
  });

  it('turns on the daily auto queue and shows the tracker funnel', async () => {
    let put: unknown = null;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs/queue`, () =>
        HttpResponse.json({ limit: 10, used_today: 0, items: [] }),
      ),
      http.put(`${BASE}/jobs/preferences`, async ({ request }) => {
        put = await request.json();
        return HttpResponse.json({ ...(put as object), last_auto_fill_on: null });
      }),
    );
    const { unmount } = renderRoutes('/jobs/queue');
    fireEvent.click(await screen.findByRole('switch', { name: 'Добирать очередь каждый день' }));
    await waitFor(() => expect(put).toEqual({ auto_queue: true, search_id: null }));
    expect(await screen.findByRole('combobox', { name: 'По поиску' })).toBeInTheDocument();
    unmount();

    server.use(
      http.get(`${BASE}/jobs/applications`, () => HttpResponse.json([])),
      http.get(`${BASE}/jobs/funnel`, () =>
        HttpResponse.json({
          total: 4,
          stages: [
            { key: 'applied', label: 'Отправлено', count: 4 },
            { key: 'screening', label: 'Скрининг', count: 2 },
            { key: 'interview', label: 'Собеседование', count: 1 },
            { key: 'offer', label: 'Оффер', count: 0 },
          ],
          countries: ['Германия'],
          sources: ['greenhouse'],
          resumes: [],
        }),
      ),
    );
    renderRoutes('/jobs/tracker');
    const funnel = await screen.findByRole('region', { name: 'Воронка откликов' });
    expect(within(funnel).getByText('Воронка: 4 отправлено')).toBeInTheDocument();
    expect(within(funnel).getByRole('meter', { name: 'Скрининг' })).toHaveAttribute(
      'aria-valuenow',
      '2',
    );
    expect(within(funnel).getAllByText('50% от пред.')).toHaveLength(2);
  });

  it('walks a new user through resume and questions to a picked feed, then resets the pick', async () => {
    const feedUrls: string[] = [];
    let profileBody: unknown = null;
    let resumeBody: unknown = null;
    server.use(
      http.get(`${BASE}/jobs/profile`, () => HttpResponse.json({ ...EMPTY_PROFILE, onboarded: false, updated_at: null })),
      ...base(),
      http.put(`${BASE}/jobs/profile`, async ({ request }) => {
        profileBody = await request.json();
        return HttpResponse.json({ ...(profileBody as object), onboarded: true, updated_at: '2026-12-05T09:00:00Z' });
      }),
      http.get(`${BASE}/jobs/resumes`, () => HttpResponse.json(resumeBody ? [resume] : [])),
      http.post(`${BASE}/jobs/resumes`, async ({ request }) => {
        resumeBody = await request.json();
        return HttpResponse.json(resume, { status: 201 });
      }),
      http.get(`${BASE}/jobs`, ({ request }) => {
        feedUrls.push(request.url);
        return HttpResponse.json(page([job]));
      }),
    );
    renderRoutes('/jobs');

    // Шаг 1: резюме
    expect(await screen.findByText('Подберём вакансии под вас')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Очередь/ })).not.toBeInTheDocument();
    fireEvent.change(await screen.findByLabelText('Название версии'), { target: { value: 'Backend EN' } });
    fireEvent.change(screen.getByLabelText('Текст резюме'), { target: { value: 'Python, FastAPI, PostgreSQL' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(resumeBody).toEqual({ title: 'Backend EN', text: 'Python, FastAPI, PostgreSQL' }));

    // Шаг 2: три вопроса, страна — с карты
    const geo = await screen.findByRole('region', { name: 'Где вы хотите работать?' });
    fireEvent.click(await within(geo).findByRole('button', { name: 'Великобритания · 1' }));
    fireEvent.click(within(geo).getByRole('button', { name: 'Удалёнка из любой страны' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалённо' }));
    fireEvent.click(screen.getByRole('button', { name: /^Backend/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Показать вакансии' }));
    await waitFor(() =>
      expect(profileBody).toEqual({ regions: ['remote'], countries: ['GB'], workplace: ['remote'], roles: ['backend'] }),
    );

    // Лента с подбором: понятно, почему показано именно это
    const banner = await screen.findByRole('status', { name: 'Подбор' });
    expect(banner).toHaveTextContent('Подобрано под ваше резюме и ответы: Великобритания, удалёнка из любой страны · удалённо · Backend');
    await screen.findByRole('article', { name: 'Senior Python Engineer — Anthropic' });
    expect(feedUrls.at(-1)).toMatch(/personal=true/);
    expect(screen.getByRole('tab', { name: /Очередь/ })).toHaveTextContent('до 10 на сегодня');

    // Сброс подбора одной кнопкой
    fireEvent.click(within(banner).getByRole('button', { name: 'Сбросить подбор' }));
    await waitFor(() => expect(feedUrls.at(-1)).not.toMatch(/personal/));
    expect(screen.getByRole('status', { name: 'Подбор' })).toHaveTextContent('Показаны все вакансии');
    fireEvent.click(screen.getByRole('button', { name: 'Вернуть подбор' }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/personal=true/));
  });

  it('lets a new user skip straight to the feed', async () => {
    let profileBody: unknown = null;
    server.use(
      http.get(`${BASE}/jobs/profile`, () => HttpResponse.json({ ...EMPTY_PROFILE, onboarded: false, updated_at: null })),
      ...base(),
      http.put(`${BASE}/jobs/profile`, async ({ request }) => {
        profileBody = await request.json();
        return HttpResponse.json({ ...EMPTY_PROFILE, onboarded: true, updated_at: '2026-12-05T09:00:00Z' });
      }),
      http.get(`${BASE}/jobs/resumes`, () => HttpResponse.json([])),
      http.get(`${BASE}/jobs`, () => HttpResponse.json(page([job]))),
    );
    renderRoutes('/jobs');

    fireEvent.click(await screen.findByRole('button', { name: 'Просто покажите вакансии' }));
    await waitFor(() => expect(profileBody).toEqual(EMPTY_PROFILE));
    expect(await screen.findByRole('article', { name: 'Senior Python Engineer — Anthropic' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Настроить подбор' })).toHaveAttribute('href', '/jobs/setup');
  });

  it('suggests the next step when the pick finds nothing', async () => {
    server.use(
      http.get(`${BASE}/jobs/profile`, () =>
        HttpResponse.json({ ...EMPTY_PROFILE, countries: ['DE'], onboarded: true, updated_at: '2026-12-05T09:00:00Z' }),
      ),
      ...base(),
      http.get(`${BASE}/jobs`, ({ request }) =>
        HttpResponse.json(new URL(request.url).searchParams.get('personal') ? page([]) : page([job])),
      ),
    );
    renderRoutes('/jobs');

    expect(await screen.findByText('Под ваш подбор ничего не нашлось')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Изменить подбор' })[0]).toHaveAttribute('href', '/jobs/setup');
    fireEvent.click(screen.getByRole('button', { name: 'Показать все вакансии' }));
    expect(await screen.findByRole('article', { name: 'Senior Python Engineer — Anthropic' })).toBeInTheDocument();
  });
});
