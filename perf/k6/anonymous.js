// Анонимный трафик: главная, роадмапы. Запуск: k6 run perf/k6/anonymous.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';
import { BASE, perEndpointStats, sqlCount } from './lib.js';

const sql = new Trend('sql_queries');

const endpoints = [
  ['home', '/home/'],
  ['roadmaps', '/roadmaps/'],
  ['professions', '/roadmaps/professions'],
];

export const options = {
  scenarios: {
    anonymous: { executor: 'constant-vus', vus: Number(__ENV.VUS || 10), duration: __ENV.DURATION || '30s' },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    // baseline Фазы 1: только измеряем, пороги станут жёсткими после Фазы 2
    ...perEndpointStats(endpoints.map(([n]) => n)),
  },
};



export default function () {
  for (const [name, path] of endpoints) {
    const res = http.get(`${BASE}${path}`, { tags: { endpoint: name } });
    check(res, { [`${name} 200`]: (r) => r.status === 200 });
    const n = sqlCount(res);
    if (n !== null) sql.add(n, { endpoint: name });
  }
  sleep(1);
}
