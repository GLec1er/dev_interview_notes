// Общие хелперы k6. BASE_URL по умолчанию — локальный API.
import http from 'k6/http';
import { check } from 'k6';

export const BASE = __ENV.BASE_URL || 'http://localhost:8888/api/v1';

export function login(email, password) {
  const res = http.post(`${BASE}/auth/login`, JSON.stringify({ email, password }), {
    headers: { 'Content-Type': 'application/json' },
  });
  check(res, { 'login 200': (r) => r.status === 200 });
  return res;
}

// Server-Timing: app;dur=…, db;dur=…;desc="N queries"
export function sqlCount(res) {
  const m = /desc="(\d+) queries"/.exec(res.headers['Server-Timing'] || '');
  return m ? Number(m[1]) : null;
}

// Пороги-пустышки по тегу endpoint: k6 печатает p50/p95 по каждому эндпоинту в итоговой сводке.
export function perEndpointStats(names) {
  const t = {};
  for (const n of names) {
    t[`http_req_duration{endpoint:${n}}`] = ['p(50)>=0', 'p(95)>=0'];
  }
  return t;
}
