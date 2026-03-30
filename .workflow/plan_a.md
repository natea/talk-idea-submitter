# Implementation Plan — Talk Idea Submitter

## Overview

A Bun + TypeScript monolith serving a REST API and static HTML/CSS/JS frontend.
SQLite persistence via `bun:sqlite`. No external dependencies beyond Bun runtime.

**All files go in `.` (repo root = project root = `APP_DIR`).**

---

## Toolchain

| Tool | Purpose | Detection |
|------|---------|-----------|
| `bun` (1.3.8) | Runtime, package manager, test runner, TypeScript executor | `package.json` at root |
| `tsc` (via `typescript` dev dep) | Type checking | `tsconfig.json` at root |
| `bun:sqlite` | SQLite persistence | Built into Bun, no install needed |

### Workflow script behaviour with `APP_DIR=.`
- **install-deps.sh**: runs `bun install` (root `package.json`, no `pyproject.toml`)
- **build.sh**: runs `bun run build` (root `package.json`, no `pyproject.toml`)
- **typecheck.sh**: runs `bun run typecheck` (root `tsconfig.json`)
- **lint.sh**: skips (no `eslint.config.js` in `frontend/`)
- **test.sh**: no automatic coverage for root `package.json` (only `frontend/package.json` path is wired); tests are run directly via `bun test` — document this in README

---

## File Map

```
.                                   ← APP_DIR / project root
├── package.json                    ← task 1.1
├── tsconfig.json                   ← task 1.1
├── src/
│   ├── types.ts                    ← task 1.2 (shared Idea interface)
│   ├── db.ts                       ← tasks 1.2, 1.3 (schema + init + queries)
│   ├── ratelimit.ts                ← task 4.2 (in-memory IP rate limiter)
│   ├── server.ts                   ← tasks 2.1–2.4, 4.1 (HTTP server + routes + static serving)
│   └── __tests__/
│       └── api.test.ts             ← task 4.3 (end-to-end API tests with bun:test)
├── public/
│   ├── index.html                  ← tasks 3.1, 3.6 (form + list container + empty state)
│   ├── styles.css                  ← task 3.2 (mobile-friendly, AI Tinkerers colors)
│   └── app.js                      ← tasks 3.3–3.5 (fetch, render, vote + localStorage dedup)
└── data/
    └── .gitkeep                    ← directory for ideas.db (SQLite file, gitignored)
```

---

## Dependency Order

```
1. package.json + tsconfig.json          (no deps)
2. src/types.ts                          (no deps)
3. src/db.ts                             (depends on: types.ts)
4. src/ratelimit.ts                      (no deps)
5. src/server.ts                         (depends on: db.ts, ratelimit.ts, types.ts)
6. public/index.html                     (standalone)
7. public/styles.css                     (standalone)
8. public/app.js                         (depends on: API shape from server.ts)
9. src/__tests__/api.test.ts             (depends on: server.ts — imports + starts server in test)
```

---

## Capability → File Mapping

### `idea-submission` (spec: `openspec/changes/talk-idea-submitter/specs/idea-submission/spec.md`)
- **API**: `POST /api/ideas` in `src/server.ts`
  - Validates `description` (non-empty, ≤500 chars) and `requesterName` (non-empty, ≤100 chars)
  - `nominatedSpeaker` optional (≤100 chars if present)
  - Returns HTTP 201 + created idea JSON on success
  - Returns HTTP 400 + error message on validation failure
- **DB**: `INSERT` in `src/db.ts`, schema in same file
- **Frontend**: form in `public/index.html`, submit handler + validation in `public/app.js`

### `idea-listing` (spec: `openspec/changes/talk-idea-submitter/specs/idea-listing/spec.md`)
- **API**: `GET /api/ideas` in `src/server.ts`
  - Returns HTTP 200 + JSON array sorted `votes DESC, createdAt DESC`
- **DB**: `SELECT` query in `src/db.ts`
- **Frontend**: list rendering + empty-state in `public/app.js`, card template in `public/index.html`

### `idea-voting` (spec: `openspec/changes/talk-idea-submitter/specs/idea-voting/spec.md`)
- **API**: `POST /api/ideas/:id/vote` in `src/server.ts`
  - Returns HTTP 200 + updated idea on success
  - Returns HTTP 404 if idea not found
- **DB**: `UPDATE votes = votes + 1` in `src/db.ts`
- **Frontend**: vote button + localStorage dedup + optimistic UI update in `public/app.js`

---

## Data Model

**SQLite table: `ideas`**
```sql
CREATE TABLE IF NOT EXISTS ideas (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  description     TEXT    NOT NULL,
  requesterName   TEXT    NOT NULL,
  nominatedSpeaker TEXT,
  votes           INTEGER NOT NULL DEFAULT 0,
  createdAt       TEXT    NOT NULL  -- ISO 8601 UTC string
);
```

**JSON shape returned by API:**
```json
{
  "id": 1,
  "description": "How to build AI agents with Claude",
  "requesterName": "Nate",
  "nominatedSpeaker": "Bobby",
  "votes": 0,
  "createdAt": "2026-03-30T20:00:00.000Z"
}
```

---

## API Routes

| Method | Path | Handler | Response |
|--------|------|---------|----------|
| `GET` | `/api/ideas` | list all ideas, sorted | `200 []Idea` |
| `POST` | `/api/ideas` | create idea | `201 Idea` or `400 {error}` |
| `POST` | `/api/ideas/:id/vote` | increment votes | `200 Idea` or `404 {error}` |
| `GET` | `/*` | serve `public/` static files | `200` file or `404` |

---

## Rate Limiting (task 4.2)

Simple in-memory counter in `src/ratelimit.ts`:
- Track `Map<ip, {count, windowStart}>` per POST endpoint
- Window: 60 seconds, limit: 10 requests per IP
- Return `429 Too Many Requests` when exceeded
- Applied to `POST /api/ideas` and `POST /api/ideas/:id/vote`

---

## Frontend Behaviour Details

### `public/app.js`
- `loadIdeas()`: `fetch('/api/ideas')` on page load → render cards or empty state
- `handleSubmit(e)`: client-side validation → `fetch POST /api/ideas` → clear form, show success toast, prepend new card
- `handleVote(id)`: check `localStorage.getItem('voted_ideas')` (JSON array) → if not voted: `fetch POST /api/ideas/:id/vote` → update count + add to localStorage + disable button
- `renderCard(idea)`: builds a DOM card with all fields; `nominatedSpeaker` row hidden if null
- Vote state on load: after `loadIdeas()`, check each idea's id against localStorage and mark buttons appropriately

### localStorage key
- Key: `voted_ideas` — value: JSON-encoded array of idea IDs (integers)

### Empty state
- If `GET /api/ideas` returns `[]`, render: *"No ideas yet — be the first to submit one!"*

---

## `package.json` Scripts

```json
{
  "name": "talk-idea-submitter",
  "version": "1.0.0",
  "scripts": {
    "start":     "bun run src/server.ts",
    "build":     "bun build src/server.ts --outdir dist --target bun",
    "typecheck": "tsc --noEmit",
    "test":      "bun test"
  },
  "devDependencies": {
    "typescript": "^5.0.0",
    "@types/bun": "latest"
  }
}
```

> `bun build` compiles the server to a self-contained binary in `./dist/`.
> The `build` script satisfies the `build.sh` workflow step.

---

## `tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "types": ["bun-types"],
    "noEmit": true
  },
  "include": ["src/**/*"]
}
```

---

## Step-by-Step Build Instructions

```bash
# 1. Install dependencies
cd .
bun install

# 2. Type-check
bun run typecheck

# 3. Run tests
bun test

# 4. Build (produces ./dist/server)
bun run build

# 5. Start development server
bun run start
# → http://localhost:3000
```

### Workflow script commands (as used by fabro)
```bash
APP_DIR=. bash fabro/workflows/generic-build/scripts/install-deps.sh
APP_DIR=. bash fabro/workflows/generic-build/scripts/build.sh
APP_DIR=. bash fabro/workflows/generic-build/scripts/typecheck.sh
# tests: run directly — bun test (test.sh doesn't cover root package.json)
```

---

## Integration Points

1. **`src/db.ts` ↔ `src/server.ts`**: server imports `getIdeas`, `createIdea`, `voteOnIdea`, `initDb` from db module
2. **`src/ratelimit.ts` ↔ `src/server.ts`**: server calls `checkRateLimit(ip, endpoint)` before mutating endpoints
3. **`public/app.js` ↔ API**: all fetch calls use relative paths (`/api/...`) — no hardcoded host
4. **`src/server.ts` ↔ `public/`**: static file serving maps `/*` to `./public/` directory
5. **`src/__tests__/api.test.ts` ↔ `src/server.ts`**: tests import server module, start on ephemeral port, make real HTTP requests, use in-memory DB (`:memory:`)

---

## Acceptance Criteria Checklist

### idea-submission
- [x] Form has description (textarea, required, max 500), requesterName (input, required, max 100), nominatedSpeaker (input, optional, max 100)
- [x] Client-side validation blocks submit on empty required fields
- [x] `POST /api/ideas` returns 201 + full idea object with `id`, `votes: 0`, `createdAt`
- [x] `POST /api/ideas` returns 400 on missing/empty required fields
- [x] Successful submit clears form and shows success message
- [x] New idea appears in listing after submission

### idea-listing
- [x] `GET /api/ideas` returns 200 + JSON array
- [x] Ideas sorted by votes DESC, createdAt DESC
- [x] Each card shows: description, requesterName, nominatedSpeaker (if set), votes, date
- [x] Empty state message when no ideas exist

### idea-voting
- [x] Upvote button increments vote count by 1
- [x] UI updates immediately (optimistic update)
- [x] `POST /api/ideas/:id/vote` returns 200 + updated idea
- [x] `POST /api/ideas/:id/vote` returns 404 for non-existent id
- [x] localStorage prevents duplicate votes from same browser
- [x] Vote state (button disabled/active) reflects localStorage on page load
- [x] Vote state persists across page reloads

---

## Notes / Risks

- **DB file location**: `./data/ideas.db` — created on first server start. `data/` is gitignored (`.gitkeep` committed).
- **Port**: Server listens on `PORT` env var, defaulting to `3000`.
- **Static serving**: Bun's `file()` API serves `public/` files. `index.html` served for `/` and unknown routes (SPA-style fallback not needed — it's a single page).
- **No build step for frontend**: vanilla JS, no bundling needed. `public/app.js` is served as-is.
- **Test isolation**: tests use `:memory:` SQLite so they don't touch `data/ideas.db`.
- **Rate limit state**: resets on server restart (in-memory). Acceptable for MVP.
