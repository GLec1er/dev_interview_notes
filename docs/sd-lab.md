# System Design simulator (`/system-design`)

The step-by-step System Design simulator came from the public repository
[GLec1er/system_design](https://github.com/GLec1er/system_design) (`simulator/`, previously served from GitHub Pages).
Stage 0 moved it here **as is**: plain HTML/CSS/JS, no build step.

| Path | What |
|---|---|
| `frontend/public/sd-lab/` | The simulator copied from `simulator/` (Vite copies it to `dist/sd-lab/`, Caddy serves it from the same origin). Without the test files, `serve.js`, `make-pages.js`, the simulator's own landing page `index.html` and the Okto mascot (`octo3d.js`, three.js, `img/octo.webp`): InterviewBox has its own mascot Bit. |
| `frontend/sd-lab-tests/` | The node tests of the engine and every chapter (`lab/test-*.js`), paths adjusted. `yarn test:sd-lab`, runs in CI. |
| `frontend/src/pages/SystemDesignPage/` | `/system-design` (catalog, below) and `/system-design/:chapter` (the chapter in a same-origin iframe). `chapters.ts` is a copy of `CH`/`BOOKS` from `chapters.js`; `chapters.test.ts` fails when they diverge. |
| `frontend/src/queries/sdLab.ts` | Progress bridge (below). |
| `app/routers/sd_lab.py` | `GET /api/v1/me/sd-progress` (every chapter: `step`, `done`, `updated_at`), `GET/PUT /api/v1/me/sd-progress/{chapter}`, table `sd_progress(user_id, chapter, state jsonb, updated_at)`. |

## Embedding protocol

The chapter page loads `/sd-lab/chN/index.html?embed=1&theme=light|dark&lang=ru`.

- `chapters.js`: with `embed=1` inside a frame it sets `window.SD_EMBED` and `<html data-embed>`; `lab.css` hides the
  simulator's own rail, top bar and footer. The theme comes from `?theme=` and later from
  `postMessage({ type: 'sd-lab:theme', theme })`; `{ type: 'sd-lab:lang', lang }` reloads the chapter with another `?lang=`
  (InterviewBox is Russian-only, so the parent always sends `ru`).
- Opened directly outside a frame, `/sd-lab/chN/…` redirects to `/system-design/chN` (the simulator has no shell of its own
  any more).
- `lab.js` `save()`: besides `localStorage['sd-lab-chN']` it posts `{ type: 'sd-lab:save', chapter, state }` to the parent.
  Both sides check `event.origin` and `event.source`.

## Progress

- Guest: unchanged, `localStorage['sd-lab-chN']` only.
- Signed in: before the iframe loads, the parent fetches the server copy and writes it to `localStorage['sd-lab-chN']`
  (same origin, so `lab.js` reads it as its own). Saves from the chapter go to `PUT` with a 1.5 s debounce, flushed on
  leaving the page (`fetch` with `keepalive` on `pagehide`). If the server is empty and the browser has guest progress,
  it is uploaded. `localStorage['sd-lab-dirty-chN'] = <user id>` marks a save that has not reached the server yet; on the
  next visit the local copy wins and is uploaded. The server does not interpret `state` (64 KB cap): `lab.js` validates
  it on load (`clean()`).

The chapter also stores `done` in its state (how many of the 6 steps pass, computed by the engine in `renderSteps()`);
`load()` ignores it and recomputes. The catalog reads `step` and `done` from the list endpoint, or from localStorage for a
guest, and invalidates the list after every chapter save.

## Catalog

`/system-design` is not a flat list: a hero with the six steps of a chapter and a "Continue" button (the latest started
chapter), four track cards (SDI Vol. 2, Data Engineering, AI, classic interview; `tracks.ts`), then search (title,
abbreviation, description, technology, "глава N"), progress and sort selects, and technology chips with counts. Technology
chips on a card filter by that technology. Every filter lives in the query string (`q`, `track`, `tech`, `status`, `sort`),
so a filtered list can be shared and "back" from a chapter returns to it. Logic is in `catalog.ts` (`catalog.test.ts`).

## Updating the copy

Changes to the simulator itself still happen in `system_design`. To bring them over: copy `simulator/` into
`frontend/public/sd-lab/` again (same excludes), re-apply the embed hooks (search for `SD_EMBED` and `data-embed` in
`chapters.js`, `lab/lab.js`, `lab/lab.css`), drop Okto again and keep the `done` field in `lab.js`, copy `lab/test-*.js` into `frontend/sd-lab-tests/` with the path fix, and
update `chapters.ts` if chapters were added. Stage 1+ (engine in TypeScript, React UI) removes this copy step.
