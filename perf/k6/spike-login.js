// Нагрузка на логин (bcrypt/argon2 + rate limit): ожидаются 429 после лимита, но не 5xx.
import http from 'k6/http';
import { check } from 'k6';
import { BASE } from './lib.js';

export const options = {
  scenarios: { login: { executor: 'constant-arrival-rate', rate: 5, timeUnit: '1s', duration: '20s', preAllocatedVUs: 10 } },
  thresholds: { 'http_req_failed{expected_response:true}': ['rate<0.01'] },
};

export default function () {
  const res = http.post(`${BASE}/auth/login`, JSON.stringify({ email: 'nobody@example.com', password: 'Wrong1!pass' }), {
    headers: { 'Content-Type': 'application/json' },
    responseCallback: http.expectedStatuses(401, 429),
  });
  check(res, { 'no 5xx': (r) => r.status < 500 });
}
