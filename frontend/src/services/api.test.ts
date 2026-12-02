import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import api from './api';

const BASE = 'http://localhost:8888/api/v1';
const server = setupServer();

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('api client token refresh', () => {
  it('refreshes once on 401 and retries the request', async () => {
    let refreshCalls = 0;
    let protectedCalls = 0;
    server.use(
      http.get(`${BASE}/questions/`, () => {
        protectedCalls += 1;
        return protectedCalls === 1
          ? HttpResponse.json({ detail: 'expired' }, { status: 401 })
          : HttpResponse.json({ ok: true });
      }),
      http.post(`${BASE}/auth/refresh`, () => {
        refreshCalls += 1;
        return HttpResponse.json('new-token');
      }),
    );
    const res = await api.get('/questions/');
    expect(res.data).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(protectedCalls).toBe(2);
  });

  it('queues concurrent 401s behind a single refresh', async () => {
    let refreshCalls = 0;
    const seen: Record<string, number> = {};
    server.use(
      http.get(`${BASE}/a`, () => {
        seen.a = (seen.a ?? 0) + 1;
        return seen.a === 1
          ? HttpResponse.json({}, { status: 401 })
          : HttpResponse.json({ r: 'a' });
      }),
      http.get(`${BASE}/b`, () => {
        seen.b = (seen.b ?? 0) + 1;
        return seen.b === 1
          ? HttpResponse.json({}, { status: 401 })
          : HttpResponse.json({ r: 'b' });
      }),
      http.post(`${BASE}/auth/refresh`, async () => {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 30));
        return HttpResponse.json('tok');
      }),
    );
    const [a, b] = await Promise.all([api.get('/a'), api.get('/b')]);
    expect([a.data.r, b.data.r]).toEqual(['a', 'b']);
    expect(refreshCalls).toBe(1);
  });

  it.each(['/auth/login', '/auth/register', '/auth/forgot-password', '/auth/reset-password'])(
    'does not try to refresh when %s answers 401/400',
    async (path) => {
      let refreshCalls = 0;
      server.use(
        http.post(`${BASE}${path}`, () => HttpResponse.json({ detail: 'nope' }, { status: 401 })),
        http.post(`${BASE}/auth/refresh`, () => {
          refreshCalls += 1;
          return HttpResponse.json('x');
        }),
      );
      await expect(api.post(path, {})).rejects.toMatchObject({
        response: { status: 401 },
      });
      expect(refreshCalls).toBe(0);
    },
  );

  it('rejects with the original error when refresh itself fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    server.use(
      http.get(`${BASE}/me-ish`, () =>
        HttpResponse.json({ detail: 'Not authenticated' }, { status: 401 }),
      ),
      http.post(`${BASE}/auth/refresh`, () =>
        HttpResponse.json({ detail: 'bad refresh' }, { status: 401 }),
      ),
    );
    await expect(api.get('/me-ish')).rejects.toMatchObject({
      response: { status: 401, data: { detail: 'Not authenticated' } },
    });
  });

  it('does not retry a request twice', async () => {
    let calls = 0;
    server.use(
      http.get(`${BASE}/loop`, () => {
        calls += 1;
        return HttpResponse.json({}, { status: 401 });
      }),
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.json('t')),
    );
    await expect(api.get('/loop')).rejects.toBeTruthy();
    expect(calls).toBe(2);
  });

  it('passes non-401 errors through untouched', async () => {
    server.use(http.get(`${BASE}/boom`, () => HttpResponse.json({ detail: 'x' }, { status: 500 })));
    await expect(api.get('/boom')).rejects.toMatchObject({
      response: { status: 500 },
    });
  });
});
