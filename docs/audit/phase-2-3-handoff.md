# Phases 2–3 lite: handoff for frontend part 2

This branch, `audit/phase-2-3-integration`, is `main` plus four merged branches:

| Branch | What it brings |
|---|---|
| `claude/audit-phase-2-backend-75885a` | Phase 2 lite backend (T2.1–T2.5, T2.8, T2.11) |
| `claude/audit-phase-3-frontend-b3c8e3` | Phase 3 lite frontend, part 1 (T3.2–T3.5) |
| `audit/frontend-redesign` | the owner's redesign WIP for the questions page, company questions page and company card |
| `fix/ci-trivy-and-screenshots` | trivy-action pinned by SHA; screenshots removed from the repo |

Scope decision (2026-12-02): pet project, at most ~100 users. The goal is that backend and frontend work correctly and feel fast. Out of scope:
- caching and Redis;
- SEO and SSG;
- metrics and web-vitals;
- scaling and load testing.

## Backend API changes the frontend must adopt

### Questions
- **`GET /questions/`:**
  - Items no longer carry `content` or `answers`. `?include=content` adds `content`, but never answers.
  - New `facets.difficulty {easy, medium, hard}`, computed with every filter except difficulty.
  - New `q` (search, max 200 chars).
  - Items keep `companies`, `company_id`, `category`, `user_id` and `source`.
- **`GET /companies/{id}/questions`:** the same light items; `?include=content` works here too.
- **`GET /questions/by-slug/{slug}` (new):**
  - Returns the question, its published answers (admin sees all), `category`, `companies` and `next_id`/`next_slug`/`prev_id`/`prev_slug`.
  - Next and previous stay within the question's category, ordered by `(position, id)`, visible questions only.
  - They ignore list filters such as difficulty or company.
  - The by-id endpoint is unchanged.

### Progress and favorites
- **`GET /me/progress` (new):** returns `{completed_ids, favorite_ids}`, visible questions only.
- **Complete and favorite:**
  - Both are idempotent: a double click or parallel requests give 200.
  - An invisible question gives 404.
  - The old `/is-completed`, `/is-favorited` and `limit≤1000` still work for now; DB-19 will remove them after the frontend stops using them.
- **Stats:** same shape, and the percentage is never above 100.

### Other endpoints
- **`GET /companies/`:** new `q`.
- **`GET /users/`:** new `q`, `limit` (max 1000, default 1000) and `page_number`.
- **`POST /users/feedback`:** now returns 202. `subject` is capped at 200 chars and `message` at 5000 (422 above).
- **All endpoints:** statements time out after 5 s.

## Known breakage until part 2 lands

- **Interview mode** (`pages/InterviewModePage.tsx`): it reads `question.content` and `question.answers[0].content` from the company questions list. With light list items it renders empty cards. It must use `?include=content` for the question text, and fetch answers per question (e.g. by-slug or by-id) when a card opens.
- **Admin questions** (`components/Admin/Questions/index.tsx`): when loading the full question fails, the edit form falls back to `question.content` from the list, which is now empty. The publish toggle also sends `content: question.content` from a list item. Both must load the full question first, or send only the fields being changed.
- **Admin answers** (`components/Admin/Answers/index.tsx`): it loads `getQuestions(1, 1000000)`, which is not allowed (limit max 1000). Switch to server-side search.

## Frontend part 1: what is done
- **Router:** data router with lazy routes, `errorElement`, 404, `ScrollRestoration`, session expiry with `returnTo`, and `/admin/:section`.
- **Bundle:** PrismLight with 8 languages, lazy CodeBlock, manualChunks and an admin chunk. Entry gzip went from 515 KiB to about 260 KiB; the 200 KB target is not met, and MUI is the bulk.
- **Static files:** Caddy serves `/assets/*` as immutable with real 404s, precompressed br and gzip, `no-cache` html. Fonts are self-hosted.
- **Markdown:** react-markdown with a safe-text plugin (`__name__` and `N*M` stay literal), answers error vs empty, avatar `null`, memoized contexts, safe storage access.

## Frontend part 2: what is left

1. **T3.1, React Query on the new API:**
   - one `QueryClientProvider`;
   - query hooks per feature;
   - `/me/progress` instead of per-question `isQuestionCompleted` effects;
   - optimistic complete and favorite;
   - no more `limit=1000` "load everything" loops (`allQuestionsCache`, `getAllCompanyQuestions`, `useNextQuestion`);
   - the question page uses by-slug with next and previous;
   - `AuthProvider`'s `/auth/me` becomes a query;
   - `queryClient.clear()` on session expiry;
   - axios timeout.
2. **Fix the breakage listed above:** interview mode, admin questions, admin answers.
3. **Questions page filters in the URL** (`searchParams`), so Back restores filters, page and scroll.
4. **T3.6, admin server-side pagination and search:** `q` on questions, companies and users; autocomplete for companies when linking a question.
5. **Owner's redesign:** finish the open items in `docs/superpowers/plans/2026-12-02-interviewbox-workspace-redesign.md`:
   - questions workspace layout;
   - aligned rows;
   - a "next question" block based on progress;
   - companies page checks;
   - responsive and dark/light pass.

   Compare against the mockups that plan references. `CompanyCard.tsx` hard-codes `#24201d` and `#fffdfa`; move them into theme tokens.

## Operational notes for the rollout
- **Migration `f5a3c8d27b61` (`questions.position`):** no table rewrite. It backfills by roadmap order, then `created_at`, then `id`. The first import after deploy re-sorts about 275 non-roadmap questions once (`stats.reordered`).
- **Migration `a6b4d9e38c72` (`feedback` table):** a new table only.
- **`FEEDBACK_RECIPIENT`:** a new setting; set it in the prod `.env`.
- **Backend and frontend ship together.** The backend alone breaks interview mode.
