# Final Implementation Plan — Talk Idea Submitter

## Synthesis Notes

This plan merges Plan A and Plan B. The key resolution:

- **Directory**: `./frontend/` (Plan B wins). The `fabro/workflows/generic-build/scripts/` build scripts
  check `$APP_DIR/frontend/package.json` **first**; crucially `test.sh` only runs tests via this path.
  Using root `package.json` would cause tests to be silently skipped by the workflow runner.
- **Module structure**: Plan B's `src/api/ideas.ts` separation (cleaner handlers, testable in isolation).
- **Server factory**: Plan B's `createServer(port?, dbPath?)` export (required for in-memory test isolation).
- **Rate limits**: Plan B's differentiated limits (5/min submit, 10/min vote).
- **tsconfig**: Plan B's `skipLibCheck: true` + `tests/**/*` include.
- **Acceptance criteria / data model**: Plan A's detailed checklist (more complete).
- **No postmortem** to address (`.workflow/postmortem_latest.md` does not exist).

---

## Authoritative Architecture (from design.md)

- **Single Bun process** — serves both REST API and static files
- **`bun:sqlite`** — zero-dependency persistence, no ORM
- **Vanilla JS frontend** — no framework, no build step for frontend assets
- **localStorage vote dedup** — client-side only (community trust model)
- **REST API** — `GET /api/ideas`, `POST /api/ideas`, `POST /api/ideas/:id/vote`
- **Rate limiting** — IP-based in-memory; mitigation for spam, not hard security

---

## Toolchain

| Tool | Purpose |
|------|---------|
| `bun` (≥1.3.8) | Runtime, package manager, test runner, TypeScript executor |
| `typescript` (^5) | Type checking via `tsc --noEmit` |
| `@types/bun` | Bun type definitions |
| `bun:sqlite` | Built-in SQLite (no install needed) |

---

## File Map

```
./frontend/                         ← project root (APP_DIR/frontend/)
├── package.json                    ← task 1.1
├── tsconfig.json                   ← task 1.1
├── src/
│   ├── db.ts                       ← tasks 1.2, 1.3 (Idea interface + schema + queries)
│   ├── rate-limit.ts               ← task 4.2 (in-memory IP rate limiter)
│   ├── api/
│   │   └── ideas.ts                ← tasks 2.2–2.4 (API route handlers)
│   └── server.ts                   ← tasks 2.1, 4.1 (HTTP server + router + static serving)
├── public/
│   ├── index.html                  ← tasks 3.1, 3.6
│   ├── style.css                   ← task 3.2 (mobile-friendly, AI Tinkerers colors)
│   └── app.js                      ← tasks 3.3–3.5 (fetch, render, vote + localStorage)
├── tests/
│   └── api.test.ts                 ← task 4.3 (integration tests, in-memory DB)
└── data/
    └── .gitkeep                    ← directory for ideas.db (SQLite file, gitignored)
```

---

## Dependency Order (Build Order)

```
1. package.json + tsconfig.json              (no deps)
2. frontend/src/db.ts                        (no internal deps; defines Idea interface)
3. frontend/src/rate-limit.ts               (no internal deps)
4. frontend/src/api/ideas.ts                (imports: db.ts)
5. frontend/src/server.ts                   (imports: db.ts, rate-limit.ts, api/ideas.ts)
6. frontend/public/index.html               (standalone)
7. frontend/public/style.css                (standalone)
8. frontend/public/app.js                   (standalone; fetches API at runtime)
9. frontend/tests/api.test.ts               (imports: server.ts; runs after all above)
```

---

## Data Model

### SQLite table: `ideas`

```sql
CREATE TABLE IF NOT EXISTS ideas (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  description      TEXT    NOT NULL,
  requesterName    TEXT    NOT NULL,
  nominatedSpeaker TEXT,
  votes            INTEGER NOT NULL DEFAULT 0,
  createdAt        TEXT    NOT NULL   -- ISO 8601 UTC string
);
```

### JSON shape returned by API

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
| `GET` | `/api/ideas` | `handleGetIdeas` | `200 Idea[]` |
| `POST` | `/api/ideas` | rate-limit(5/min) → `handleCreateIdea` | `201 Idea` or `400 {error}` |
| `POST` | `/api/ideas/:id/vote` | rate-limit(10/min) → `handleVoteIdea` | `200 Idea` or `404 {error}` |
| `GET` | `/` | serve `public/index.html` | `200` |
| `GET` | `/style.css` | serve `public/style.css` | `200` |
| `GET` | `/app.js` | serve `public/app.js` | `200` |
| `*` | `*` | `404` | `404 {error}` |

---

## Module Specifications

### `src/db.ts`

Exports the `Idea` interface and all SQLite interaction. Accepts a `dbPath` string (supports `':memory:'` for tests).

```typescript
export interface Idea {
  id: number;
  description: string;
  requesterName: string;
  nominatedSpeaker: string | null;
  votes: number;
  createdAt: string;  // ISO 8601 UTC
}

export function createDb(path: string): Database
export function getAllIdeas(db: Database): Idea[]
export function createIdea(db: Database, data: {
  description: string;
  requesterName: string;
  nominatedSpeaker?: string | null;
}): Idea
export function incrementVote(db: Database, id: number): Idea | null
```

- `createDb` runs `CREATE TABLE IF NOT EXISTS ideas (...)` on creation
- `getAllIdeas` uses `ORDER BY votes DESC, createdAt DESC`
- `createIdea` sets `createdAt` to `new Date().toISOString()`, `votes` to `0`
- `incrementVote` returns `null` if the row doesn't exist (caller handles 404)

---

### `src/rate-limit.ts`

In-memory sliding-window rate limiter. Single exported function; module-level `Map` holds state.

```typescript
export function checkRateLimit(
  ip: string,
  maxPerWindow?: number,   // default: 10
  windowMs?: number        // default: 60_000
): boolean                 // true = allowed, false = blocked
```

- Key: `ip` string (callers can prefix, e.g. `"vote:" + ip` for separate buckets)
- Reset counter when `Date.now() > entry.resetAt`
- Rate limit state is in-memory; resets on server restart (acceptable for MVP)

---

### `src/api/ideas.ts`

Pure HTTP handlers — receive `db: Database` via parameter, no module-level state. This enables full test isolation.

```typescript
import type { Database } from "bun:sqlite";
import type { Idea } from "../db";
import { getAllIdeas, createIdea, incrementVote } from "../db";

export function handleGetIdeas(db: Database): Response
export async function handleCreateIdea(db: Database, req: Request): Promise<Response>
export function handleVoteIdea(db: Database, id: number): Response
```

**Validation in `handleCreateIdea`:**
- `description`: required, non-empty after `.trim()`, max 500 chars → 400 on violation
- `requesterName`: required, non-empty after `.trim()`, max 100 chars → 400 on violation
- `nominatedSpeaker`: optional; if present, max 100 chars → 400 on violation
- Returns 201 + full `Idea` on success

**`handleVoteIdea`:**
- Returns 404 `{ error: "Idea not found" }` if `incrementVote` returns `null`
- Returns 200 + updated `Idea` on success

---

### `src/server.ts`

Entry point and router. Exports `createServer()` for testability; runs server only when `import.meta.main`.

```typescript
import { Database } from "bun:sqlite";
import { mkdirSync } from "fs";
import { join } from "path";
import { createDb } from "./db";
import { checkRateLimit } from "./rate-limit";
import { handleGetIdeas, handleCreateIdea, handleVoteIdea } from "./api/ideas";

export function createServer(
  port: number = Number(process.env.PORT ?? 3000),
  dbPath: string = process.env.DB_PATH ?? "data/ideas.db"
): ReturnType<typeof Bun.serve>

if (import.meta.main) {
  const server = createServer();
  console.log(`Listening on http://localhost:${server.port}`);
}
```

**Router logic:**
1. `GET /api/ideas` → `handleGetIdeas(db)`
2. `POST /api/ideas` → `checkRateLimit("submit:" + ip, 5)` → `handleCreateIdea(db, req)`
3. `POST /api/ideas/:id/vote` → `checkRateLimit("vote:" + ip, 10)` → `handleVoteIdea(db, id)`
4. `GET /` → `Bun.file(join(publicDir, "index.html"))`
5. `GET /style.css` → `Bun.file(join(publicDir, "style.css"))`
6. `GET /app.js` → `Bun.file(join(publicDir, "app.js"))`
7. `*` → `new Response(JSON.stringify({ error: "Not found" }), { status: 404 })`

**IP extraction:** `req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "127.0.0.1"`

**Data directory:** `mkdirSync(dirname(dbPath), { recursive: true })` before `createDb()` (only when `dbPath !== ':memory:'`)

**Static files path:** `join(import.meta.dir, "../public")`

---

### `public/index.html`

Complete HTML5 document. Two main sections:

**Section 1 — Submit form** (`<section class="submit-section">`):
- `<textarea id="description" maxlength="500" required>` + `<span id="desc-count">0/500</span>`
- `<input id="requesterName" type="text" maxlength="100" required>`
- `<input id="nominatedSpeaker" type="text" maxlength="100">`
- `<span id="description-error" class="error-msg">` (hidden by default)
- `<span id="requesterName-error" class="error-msg">` (hidden by default)
- `<div id="form-feedback">` (success/error messages)
- `<button id="submit-btn" type="submit">Submit Idea</button>`

**Section 2 — Ideas list** (`<section class="ideas-section">`):
- `<div id="ideas-list">` — populated by `app.js`

Scripts: `<script src="/app.js"></script>` at end of body.

---

### `public/style.css`

Mobile-first responsive layout. AI Tinkerers Boston color palette:

```css
--bg: #0f0f1a;          /* deep navy/black background */
--surface: #1a1a2e;     /* card surface */
--accent: #7c3aed;      /* purple accent */
--text: #e2e8f0;        /* primary text */
--muted: #94a3b8;       /* secondary text */
--success: #10b981;     /* success green */
--error: #ef4444;       /* error red */
```

Key components:
- `.idea-card` — flex layout, surface background, rounded, hover shadow
- `.vote-btn` — large touch target (min 44px), shows count, purple accent; `.voted` state greyed out
- `.empty-state` — centered, muted text
- `.loading` — loading spinner/text while fetching
- `.error-msg` — inline error (red, hidden by default)
- `#form-feedback` — success/error message area (green or red)
- Form fields: full-width on mobile, max-width on desktop

---

### `public/app.js`

Vanilla JS (ES2020, no build step). Runs on `DOMContentLoaded`.

```javascript
// Constants
const API = '/api/ideas';
const LS_KEY = 'voted_ideas';  // JSON array of idea ID numbers

// localStorage helpers
function getVotedIds()       // returns Set<number>
function markVoted(id)       // adds id to localStorage set

// Rendering
async function loadIdeas()   // fetch + render or empty state
function renderIdeas(ideas)  // builds cards, marks voted buttons
function renderCard(idea)    // returns DOM element for one idea
function escapeHtml(str)     // XSS-safe string sanitization
function formatDate(iso)     // human-readable date (locale string)

// Event handlers
async function handleSubmit(e)   // validate → POST → clear form + success msg + reload
async function handleVote(e)     // optimistic disable → POST → update count or re-enable

// Init
document.getElementById('idea-form').addEventListener('submit', handleSubmit);
document.getElementById('description').addEventListener('input', updateCharCount);
loadIdeas();
```

**Vote flow (optimistic UI):**
1. Disable button immediately and show pending state
2. `POST /api/ideas/:id/vote`
3. On 200: update vote count in DOM, call `markVoted(id)`
4. On error: re-enable button

**Submit flow:**
1. Client-side validate: description non-empty + ≤500 chars, requesterName non-empty
2. Show inline field errors on failure, abort
3. `POST /api/ideas` with JSON body
4. On 201: clear form, show success in `#form-feedback`, call `loadIdeas()`
5. On 4xx: show error message from response JSON in `#form-feedback`

**Vote state on page load:**
- After `loadIdeas()`, each rendered card checks `getVotedIds()` and disables vote button if id is present

**Empty state:**
- If `GET /api/ideas` returns `[]`, render: *"No ideas yet — be the first to submit one!"*

---

### `tests/api.test.ts`

Integration tests using `bun:test`. Each test suite creates a real server on port `0` with `':memory:'` SQLite — no mocking, no file I/O.

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { createServer } from '../src/server';

describe('Talk Idea Submitter API', () => {
  let server: ReturnType<typeof Bun.serve>;
  let base: string;

  beforeAll(() => {
    server = createServer(0, ':memory:');
    base = `http://localhost:${server.port}`;
  });

  afterAll(() => server.stop());

  // ... test cases below
});
```

**Test cases:**

`GET /api/ideas`
- Returns 200 with empty array when DB is empty

`POST /api/ideas`
- Returns 201 with full idea object (id, description, requesterName, nominatedSpeaker, votes=0, createdAt) for valid input with all fields
- Returns 201 with `nominatedSpeaker: null` when optional field omitted
- Returns 400 when description is empty string
- Returns 400 when requesterName is missing
- Returns 400 when description exceeds 500 characters
- After creation, idea appears in `GET /api/ideas`

`GET /api/ideas` — sort order
- Ideas sorted by votes DESC (higher votes appear first)
- Tiebreaker: equal votes → newer `createdAt` first

`POST /api/ideas/:id/vote`
- Returns 200 with updated idea; vote count incremented by 1
- Returns 404 for non-existent idea ID

End-to-end
- Submit idea → verify in list → vote → verify count updated

---

## Configuration Files

### `package.json`

```json
{
  "name": "talk-idea-submitter",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "start":     "bun src/server.ts",
    "build":     "bun build src/server.ts --outfile dist/server.js --target bun",
    "test":      "bun test",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "typescript": "^5"
  }
}
```

### `tsconfig.json`

```json
{
  "compilerOptions": {
    "lib": ["ESNext"],
    "target": "ESNext",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "skipLibCheck": true,
    "types": ["bun-types"]
  },
  "include": ["src/**/*", "tests/**/*"]
}
```

### Runtime Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP server port |
| `DB_PATH` | `data/ideas.db` | SQLite database file path |

---

## Build Script Compatibility Matrix

| Script | Condition | What runs |
|--------|-----------|-----------|
| `install-deps.sh` | `frontend/package.json` exists | `cd frontend && bun install` |
| `build.sh` | `frontend/package.json` exists | `cd frontend && bun run build` |
| `typecheck.sh` | `frontend/tsconfig.json` exists | `cd frontend && bun run typecheck` |
| `test.sh` | `frontend/package.json` exists | `cd frontend && bun run test` |
| `lint.sh` | No eslint config → no-op | outputs `---LINT OK---` |
| `format.sh` | No prettier config → no-op | outputs `---FORMAT OK---` |

---

## Step-by-Step Build Instructions

```bash
# 1. Install dependencies
cd frontend
bun install

# 2. Type-check
bun run typecheck

# 3. Run tests
bun run test

# 4. Build (produces dist/server.js)
bun run build

# 5. Start development server
bun run start
# → http://localhost:3000
```

### Workflow script commands (as used by fabro with APP_DIR=.)

```bash
APP_DIR=. bash fabro/workflows/generic-build/scripts/install-deps.sh
APP_DIR=. bash fabro/workflows/generic-build/scripts/build.sh
APP_DIR=. bash fabro/workflows/generic-build/scripts/typecheck.sh
APP_DIR=. bash fabro/workflows/generic-build/scripts/test.sh
```

---

## Acceptance Criteria Checklist

### idea-submission
- [ ] Form has `description` (textarea, required, max 500), `requesterName` (input, required, max 100), `nominatedSpeaker` (input, optional, max 100)
- [ ] Character counter shows current length vs 500 limit for description
- [ ] Client-side validation blocks submit on empty required fields, shows inline errors
- [ ] `POST /api/ideas` returns 201 + full idea object (`id`, `votes: 0`, `createdAt`) for valid input
- [ ] `POST /api/ideas` returns 400 on missing/empty required fields
- [ ] `POST /api/ideas` returns 400 when description exceeds 500 chars
- [ ] Successful submit clears form, shows success message in `#form-feedback`
- [ ] New idea appears in listing after submission (via `loadIdeas()` re-fetch)

### idea-listing
- [ ] `GET /api/ideas` returns 200 + JSON array
- [ ] Ideas sorted by `votes DESC, createdAt DESC`
- [ ] Each card shows: description, requesterName, nominatedSpeaker (if set), vote count, date
- [ ] Empty state message when no ideas exist
- [ ] `nominatedSpeaker` row/field hidden when null

### idea-voting
- [ ] Upvote button increments vote count by 1
- [ ] UI updates immediately (optimistic: button disabled before response)
- [ ] `POST /api/ideas/:id/vote` returns 200 + updated idea
- [ ] `POST /api/ideas/:id/vote` returns 404 for non-existent id
- [ ] On vote error, button re-enables (rollback)
- [ ] localStorage (`voted_ideas` key) prevents duplicate votes from same browser
- [ ] Vote state (button disabled) reflects localStorage on page load
- [ ] Vote state persists across page reloads

---

## Notes / Risks

- **DB file location**: `./data/ideas.db` (relative to `frontend/`) — auto-created on first server start; `data/.gitkeep` committed, `data/ideas.db` gitignored.
- **Port**: Server listens on `PORT` env var, defaulting to `3000`.
- **Static file paths**: Served by Bun's `file()` API relative to `import.meta.dir`. Path: `join(import.meta.dir, "../public", filename)`.
- **No frontend build step**: `public/app.js` is served as-is (vanilla JS).
- **Test isolation**: Tests use `':memory:'` SQLite — do not touch `data/ideas.db`.
- **Rate limit state**: Resets on server restart (in-memory). Acceptable for MVP.
- **XSS**: All user content rendered via `escapeHtml()` in `app.js` — never via `innerHTML` with raw strings.
