// Авторизованный пользователь: список вопросов, категории, компании, прогресс.
// Нужен пользователь: K6_EMAIL / K6_PASSWORD. Запуск: k6 run perf/k6/learner.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { BASE, login, perEndpointStats, sqlCount } from './lib.js';

const sql = new Trend('sql_queries');

const endpoints = [
  ['questions_page1', '/questions/?limit=20&is_published=true'],
  ['questions_page_big', '/questions/?limit=1000'],
  ['categories', '/questions/categories/'],
  ['companies', '/companies/'],
  ['companies_with_questions', '/companies/with-questions'],
  ['completion_stats', '/questions/completion/stats'],
  ['completion_by_category', '/questions/completion/stats-by-category'],
  ['favorites', '/questions/favorites/list'],
];

export const options = {
  noCookiesReset: true, // cookie jar живёт между итерациями VU
  scenarios: {
    learner: { executor: 'constant-vus', vus: Number(__ENV.VUS || 5), duration: __ENV.DURATION || '30s' },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    ...perEndpointStats(endpoints.map(([n]) => n)),
  },
};

export default function () {
  // у каждого VU свой cookie jar: логинимся один раз на VU (лимит логина — 10/мин с одного IP)
  if (__ITER === 0) login(__ENV.K6_EMAIL || 'perf@example.com', __ENV.K6_PASSWORD || 'Passw0rd!x');
  for (const [name, path] of endpoints) {
    const res = http.get(`${BASE}${path}`, { tags: { endpoint: name } });
    check(res, { [`${name} 200`]: (r) => r.status === 200 });
    const n = sqlCount(res);
    if (n !== null) sql.add(n, { endpoint: name });
  }
  sleep(1);
}
