# Performance baseline (before Phase 2)

Measured on **2026-12-02** on a developer laptop (macOS, Apple Silicon), **not** on the production VPS: absolute numbers are lower-bound; use them to compare phases on the same setup, not as production SLOs. Production figures still need to be taken (see "Not measured").

## Setup

- PostgreSQL 15 (Docker, `pg_stat_statements` on), schema from `alembic upgrade head`, real catalogue imported (4 categories, 148 companies, 445 questions, 3 roadmaps); one user with 100 completions and 30 favorites.
- API: `uvicorn --workers 2` (as in `docker-compose.prod.yml`), `LOG_LEVEL=WARNING`, no Caddy (so no gzip on API responses; Caddy compresses JSON in production).
- Load: k6 in Docker (`perf/k6/*.js`), 10 VUs anonymous / 5 VUs authenticated, 30 s each, 1 s think time.
- SQL counts come from the `Server-Timing` header added in T1.12 (`app;dur=…, db;dur=…;desc="N queries"`).
- Frontend: `yarn build` + `vite preview`, Lighthouse 12 with local Chrome.

## API: latency (ms), SQL per request, payload

| Endpoint | p50 | p95 | SQL | Bytes (raw JSON) |
| --- | ---: | ---: | ---: | ---: |
| `GET /home/` (anonymous) | 19.8 | 34.3 | 5 | 1 085 |
| `GET /roadmaps/` (anonymous) | 23.1 | 48.2 | 4 | 1 423 |
| `GET /roadmaps/professions` (anonymous) | 4.7 | 8.0 | 1 | 111 |
| `GET /roadmaps/algorithms/detail` | — | — | 5 | 24 253 |
| `GET /questions/?limit=20` | 34.5 | 70.6 | 5 | 74 061 |
| `GET /questions/?limit=1000` | 150.1 | 192.2 | 5 | **1 667 114** |
| `GET /questions/{id}` | — | — | 4 | 2 800 |
| `GET /questions/categories/` | 9.7 | 71.0 | **7** | 1 127 |
| `GET /companies/` | 9.0 | 12.3 | 3 | 37 290 |
| `GET /companies/with-questions` | 11.2 | 36.6 | 4 | 37 293 |
| `GET /questions/completion/stats` | 7.8 | 11.5 | 5 | 175 |
| `GET /questions/completion/stats-by-category` | 5.1 | 7.0 | 2 | 581 |
| `GET /questions/favorites/list` | 11.6 | 16.3 | 6 | 13 193 |
| `GET /auth/me` | — | — | 1 | 243 |

Throughput at these loads: anonymous 28 req/s with 0 % errors, authenticated 32 req/s with 0 % errors (`checks_failed 0 %`). `—` = not covered by the k6 scenarios, SQL and bytes taken with `curl`.

Observations for Phase 2:

- A 20-question page is 74 KB (full structured `content` for every question) and the "all questions" call (`limit=1000`) is 1.6 MB: light list DTOs are the biggest payload win.
- `categories` costs 7 SQL (one count per category: N+1); `/questions/{id}` and the lists load answers with a separate query.
- `/home/` always runs 5 aggregate queries; it is the first thing every visitor requests, a short cache pays off.
- `pg_stat_statements` after the run: the heaviest statement by total time is the answers loader (`SELECT answers…`, 131 calls, 8.5 ms mean, 1.1 s total), followed by the questions page query (2.3 ms mean).

## Frontend

| Metric | Value |
| --- | --- |
| Main JS bundle (`index-*.js`) | 1 665 888 B raw, **531.8 kB gzip** (single chunk, no route splitting) |
| CSS | 128 B (styles are emotion runtime) |
| `dist/` total | 2.5 MB (596 KB of it company logos and category images) |
| Lighthouse desktop (vite preview, no compression) | performance **91**, accessibility 100, best-practices 96, SEO 92; FCP 1.3 s, LCP 1.4 s, TBT 0 ms, CLS 0, TTI 1.5 s |
| Lighthouse mobile (default throttling) | performance **61**, accessibility 100, best-practices 96, SEO 92; FCP 4.2 s, LCP 4.9 s, TBT 440 ms, TTI 5.9 s |
| Lighthouse transfer size | 693 KiB (uncompressed preview server) |

Budgets: `frontend/.size-limit.json` (initial JS 560 kB gzip, set just above today's size so growth shows up) and `lighthouserc.json` (performance ≥ 0.8, accessibility/SEO ≥ 0.9). Both run in CI in **warning** mode.

## Not measured (needs the production VPS or a logged-in browser)

- Latency from a real client through Caddy/HTTP2 with compression, cold cache, 2 uvicorn workers on the VPS CPU.
- Lighthouse for authenticated screens (questions list, profile): needs a logged-in session in the test browser.
- Screen-level "bytes per screen" with API traffic included (only the initial bundle and API payloads were measured separately).
- `pg_stat_statements` on production data volume (the extension and `log_min_duration_statement=200` are enabled by `docker-compose.prod.yml` and the migration `e4f2a7b9…`; they apply after the next deploy and a Postgres restart).

## Reproduce

```bash
poetry run python scripts/dump_openapi.py >/dev/null   # sanity: app imports
# stack as in "Setup", then
docker run --rm -v "$PWD/perf/k6:/k6" -e BASE_URL=http://host.docker.internal:8888/api/v1 grafana/k6 run /k6/anonymous.js
docker run --rm -v "$PWD/perf/k6:/k6" -e BASE_URL=http://host.docker.internal:8888/api/v1 -e K6_EMAIL=… -e K6_PASSWORD=… grafana/k6 run /k6/learner.js
cd frontend && yarn build && yarn size-limit && npx lighthouse http://localhost:5173/
```
