# Plan B — Talk Idea Submitter

## Context & Constraints

- `APP_DIR=.` (repo root), per `fabro/workflows/generic-build/runs/talk-idea-submitter.toml`
- The build scripts (`install-deps.sh`, `build.sh`, `test.sh`, `typecheck.sh`) check for `$APP_DIR/frontend/package.json`
  - **All source code must go in `./frontend/`** to be picked up by the generic-build scripts
- Zero runtime npm dependencies (Bun built-ins only: `bun:sqlite`, `bun:test`, `Bun.serve`, `Bun.file`)
- Dev dependencies: `@types/bun`, `typescript` (needed for `tsc --noEmit` typecheck step)

---

## Project Structure

```
./frontend/                   ← project root (APP_DIR/frontend/)
├── package.json              ← scripts: start, build, test, typecheck
├── tsconfig.json
├── src/
│   ├── server.ts             ← HTTP server entry point + router
│   ├── db.ts                 ← SQLite init + typed query helpers
│   ├── rate-limit.ts         ← IP-based in-memory rate limiter
│   └── api/
│       └── ideas.ts          ← API route handlers (GET/POST ideas, POST vote)
├── public/
│   ├── index.html            ← SPA shell (form + ideas list)
│   ├── style.css             ← Mobile-first styles, AI Tinkerers branding
│   └── app.js                ← Vanilla JS: form, list render, voting, localStorage
└── tests/
    └── api.test.ts           ← bun:test integration tests (real HTTP against in-memory DB)
```

---

## Module Decomposition & Interfaces

### `src/db.ts`
Owns all SQLite interaction. Accepts a `dbPath` string (supports `':memory:'` for tests).

```typescript
export interface Idea {
  id: number;
  description: string;
  requesterName: string;
  nominatedSpeaker: string | null;
  votes: number;
  createdAt: string;  // ISO 8601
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

Schema:
```sql
CREATE TABLE IF NOT EXISTS ideas (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  description      TEXT    NOT NULL,
  requesterName    TEXT    NOT NULL,
  nominatedSpeaker TEXT,
  votes            INTEGER NOT NULL DEFAULT 0,
  createdAt        TEXT    NOT NULL   -- ISO 8601 UTC
);
```

Sort query: `ORDER BY votes DESC, createdAt DESC`

---

### `src/rate-limit.ts`
Stateless module with an in-memory `Map`. Keyed by `ip` (or `vote:ip` to separate limits).

```typescript
export function checkRateLimit(
  ip: string,
  maxPerWindow?: number,   // default: 10
  windowMs?: number        // default: 60_000
): boolean                 // true = allowed, false = blocked
```

Sliding-window logic: reset counter when `Date.now() > entry.resetAt`.

---

### `src/api/ideas.ts`
Pure HTTP handlers; receive the `db` instance via parameter (no module-level state, enables test isolation).

```typescript
export function handleGetIdeas(db: Database): Response
export function handleCreateIdea(db: Database, req: Request): Promise<Response>
export function handleVoteIdea(db: Database, id: number): Response
```

Validation rules (enforced in `handleCreateIdea`):
- `description`: required, non-empty after trim, max 500 chars
- `requesterName`: required, non-empty after trim, max 100 chars
- `nominatedSpeaker`: optional, max 100 chars when present
- Returns HTTP 400 with `{ error: "..." }` on violation
- Returns HTTP 201 on success

Vote handler:
- Returns HTTP 404 with `{ error: "Idea not found" }` if ID doesn't exist
- Returns HTTP 200 with updated idea on success

---

### `src/server.ts`
Entry point + router. Exports `createServer()` for testability; runs the server when `import.meta.main`.

```typescript
export function createServer(
  port?: number,     // default: process.env.PORT ?? 3000
  dbPath?: string    // default: process.env.DB_PATH ?? 'data/ideas.db'
): Server            // Bun.Server

// Routing table:
// GET  /api/ideas          → handleGetIdeas
// POST /api/ideas          → rate-limit(5/min) → handleCreateIdea
// POST /api/ideas/:id/vote → rate-limit(10/min, key="vote:ip") → handleVoteIdea
// GET  /                   → serve public/index.html
// GET  /style.css          → serve public/style.css
// GET  /app.js             → serve public/app.js
// *                        → 404
```

Static files are served via `Bun.file(path.join(import.meta.dir, '../public', staticPath))`.

Directory creation for `data/` happens via `mkdirSync(dir, { recursive: true })` before `createDb()`.

IP extraction: `X-Forwarded-For` header, falling back to `'127.0.0.1'`.

---

### `public/index.html`
Complete HTML document. Two sections:
1. `<section class="submit-section">` — form with description textarea, requester name input, nominated speaker input, feedback area, submit button
2. `<section class="ideas-section">` — `<div id="ideas-list">` populated by JS

Key element IDs used by `app.js`:
- `#idea-form`, `#description`, `#requesterName`, `#nominatedSpeaker`
- `#desc-count` (char counter display), `#description-error`, `#requesterName-error`
- `#form-feedback`, `#submit-btn`
- `#ideas-list`

---

### `public/style.css`
Mobile-first layout. AI Tinkerers Boston color palette:
- Background: `#0f0f1a` (deep navy/black)
- Surface: `#1a1a2e`
- Accent: `#7c3aed` (purple)
- Text: `#e2e8f0`
- Success: `#10b981`, Error: `#ef4444`

Key components:
- `.idea-card` — flex row, card with hover effect
- `.vote-btn` — large touch target, shows vote count, `.voted` state (greyed out, disabled)
- `.empty-state` — centered, muted, encouraging message
- `.loading` — loading indicator
- Form fields with inline validation error display

---

### `public/app.js`
Vanilla JS module (no build step). Key functions:

```javascript
// localStorage helpers
function getVotedIds(): Set<string>
function markVoted(id: string | number): void

// Data loading & rendering  
async function loadIdeas(): Promise<void>
function renderIdeas(ideas: Idea[]): void

// Event handlers
async function handleVote(e: Event): Promise<void>   // optimistic UI update
async function handleSubmit(e: Event): Promise<void>  // validate → POST → reload

// Utilities
function escapeHtml(str: string): string
function formatDate(iso: string): string  // relative or locale date
```

localStorage key: `'voted_ideas'` → JSON-serialized array of idea ID strings.

Vote flow:
1. Disable button immediately (optimistic)
2. POST to `/api/ideas/:id/vote`
3. On success: update vote count in DOM, call `markVoted(id)`
4. On error: re-enable button

Form flow:
1. Client-side validate (description non-empty, requesterName non-empty, description ≤500 chars)
2. Show inline errors on failure
3. POST JSON to `/api/ideas`
4. On 201: clear form, show success feedback, call `loadIdeas()`
5. On 4xx: show error message from response body

---

## Dependency Ordering (Build Order)

1. **Config files** — `package.json`, `tsconfig.json` (no dependencies)
2. **`src/db.ts`** — foundation, no internal imports
3. **`src/rate-limit.ts`** — standalone utility, no internal imports
4. **`src/api/ideas.ts`** — imports `db.ts`
5. **`src/server.ts`** — imports `db.ts`, `rate-limit.ts`, `api/ideas.ts`
6. **`public/index.html`** — standalone markup
7. **`public/style.css`** — standalone styles
8. **`public/app.js`** — standalone client JS (fetches API at runtime)
9. **`tests/api.test.ts`** — imports `server.ts`, runs after all above

---

## Configuration & Environment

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
| Variable  | Default           | Description                  |
|-----------|-------------------|------------------------------|
| `PORT`    | `3000`            | HTTP server port             |
| `DB_PATH` | `data/ideas.db`   | SQLite database file path    |

---

## Testing Strategy

### Framework
`bun:test` — built-in, zero config, fast.

### Approach: Full Integration Tests
Tests start a real `Bun.serve()` on a random port (port `0`) with an in-memory SQLite database (`:memory:`). No mocking. Each `describe` block or `beforeAll` creates a fresh server instance → test isolation.

```typescript
// tests/api.test.ts
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'bun:test';
import { createServer } from '../src/server';

let server: ReturnType<typeof Bun.serve>;
let baseUrl: string;

beforeAll(() => {
  server = createServer(0, ':memory:');
  baseUrl = `http://localhost:${server.port}`;
});

afterAll(() => server.stop());
```

### Test Cases

**GET /api/ideas**
- ✅ Returns 200 with empty array when no ideas exist

**POST /api/ideas**
- ✅ Returns 201 with full idea object (id, description, requesterName, nominatedSpeaker, votes=0, createdAt) for valid input with all fields
- ✅ Returns 201 with nominatedSpeaker=null when optional field omitted
- ✅ Returns 400 when description is empty
- ✅ Returns 400 when requesterName is missing
- ✅ Returns 400 when description exceeds 500 characters
- ✅ After creation, idea appears in GET /api/ideas response

**GET /api/ideas — sorting**
- ✅ Ideas sorted by votes DESC (more votes → first)
- ✅ Tiebreaker: equal votes → newest createdAt first

**POST /api/ideas/:id/vote**
- ✅ Returns 200 with updated idea, vote count incremented by 1
- ✅ Returns 404 for non-existent idea ID

**End-to-End**
- ✅ Submit idea → verify in list → vote → verify count updated

---

## Deployment Approach

### Development
```bash
cd frontend
bun install
bun run start     # or: bun src/server.ts
# open http://localhost:3000
```

### Production Build
```bash
cd frontend
bun run build     # produces dist/server.js
bun dist/server.js
```

### Process
- Single Bun process on one port
- SQLite file at `data/ideas.db` (auto-created on first run)
- No reverse proxy required for MVP; can add nginx for TLS termination

### Data Persistence
- `data/ideas.db` is the sole stateful artifact
- Backup: `cp data/ideas.db data/ideas.db.bak`

---

## Key Design Decisions (from spec, non-negotiable)

1. **No user auth** — zero-auth submission as designed
2. **localStorage vote dedup** — client-side only, no server-side vote tracking per user
3. **Rate limiting** — IP-based, in-memory, applied to POST endpoints
4. **`bun:sqlite` only** — no ORM, no external DB driver
5. **Vanilla JS frontend** — no framework, no build step for frontend assets
6. **Single process** — Bun serves both API and static files

---

## Build Script Compatibility Matrix

| Script          | Condition checked              | What runs                              |
|-----------------|-------------------------------|----------------------------------------|
| `install-deps.sh` | `frontend/package.json` exists | `bun install` in `frontend/`          |
| `build.sh`      | `frontend/package.json` exists | `bun run build` in `frontend/`        |
| `test.sh`       | `frontend/package.json` + test script defined | `bun run test` in `frontend/` |
| `typecheck.sh`  | `frontend/tsconfig.json` exists | `bun run typecheck` in `frontend/`   |
| `lint.sh`       | No eslint config → no-op       | outputs `---LINT OK---`               |
| `format.sh`     | No prettier config → no-op     | outputs `---FORMAT OK---`             |

All scripts output their terminal sentinel (`---DEPS OK---`, etc.) unconditionally at the end, so the verify gates will pass even for no-op steps.
