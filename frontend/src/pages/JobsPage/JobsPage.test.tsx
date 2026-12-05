import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderRoutes } from '../../test/renderRoutes';
import type { Access } from '../../types';
import type { Application, JobListItem, JobsAdminOverview, JobSource, Resume } from '../../types/jobs';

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
  workplace: 'hybrid',
  remote: false,
  score: 62,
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
  history: [{ stage: 'queued', at: '2026-12-05T08:00:00Z' }],
  created_at: '2026-12-05T08:00:00Z',
  updated_at: '2026-12-05T08:00:00Z',
  posting_closed: false,
  score: 62,
  match: null,
});

const base = () => [
  http.get(`${BASE}/auth/me`, () => HttpResponse.json(admin)),
  http.get(`${BASE}/me/access`, () => HttpResponse.json(access)),
  http.get(`${BASE}/jobs/meta`, () =>
    HttpResponse.json({ total_open: 1, companies: [{ company: 'Anthropic', count: 1 }], last_collected_at: '2026-12-05T08:00:00Z', has_resume: true }),
  ),
];

describe('JobsPage', () => {
  it('shows the feed, passes filters as repeated params and queues a job', async () => {
    const feedUrls: string[] = [];
    let body: unknown = null;
    server.use(
      ...base(),
      http.get(`${BASE}/jobs`, ({ request }) => {
        feedUrls.push(request.url);
        return HttpResponse.json({ items: [body ? { ...job, application_id: APP, stage: 'queued' } : job], total: 1 });
      }),
      http.post(`${BASE}/jobs/applications`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(application('queued'), { status: 201 });
      }),
    );
    renderRoutes('/jobs');

    const card = await screen.findByRole('article', { name: 'Senior Python Engineer — Anthropic' });
    expect(within(card).getByText('score 62')).toBeInTheDocument();
    expect(within(card).getByText('резюме 75%')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Откликнуться/ })).toHaveAttribute('href', job.apply_url);

    fireEvent.click(within(card).getByRole('button', { name: 'В очередь' }));
    await waitFor(() => expect(body).toEqual({ posting_id: POSTING, stage: 'queued' }));
    expect(await within(card).findByText(/В очереди/)).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'География' }));
    fireEvent.click(await screen.findByRole('option', { name: /США/ }));
    fireEvent.click(await screen.findByRole('option', { name: /Европа/ }));
    await waitFor(() => expect(feedUrls.at(-1)).toMatch(/regions=us&regions=eu|regions=eu&regions=us/));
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
    fireEvent.change(screen.getByLabelText('Название версии'), { target: { value: 'Backend EN' } });
    fireEvent.change(screen.getByLabelText('Текст резюме'), { target: { value: 'Python developer, 6 years' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByRole('button', { name: /Backend EN/ })).toBeInTheDocument();
    expect(screen.getByText(/Основное/)).toBeInTheDocument();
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
});
