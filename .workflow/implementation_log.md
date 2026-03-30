# Implementation Log — Talk Idea Submitter

## Date: 2026-03-30

## Status: ✅ Complete

---

## Files Created

### Configuration
- `frontend/package.json` — bun scripts: start, build, test, typecheck
- `frontend/tsconfig.json` — ESNext, bundler module resolution, skipLibCheck, strict
- `frontend/.gitignore` — excludes node_modules/, dist/, data/*.db

### Backend (TypeScript / Bun)
- `frontend/src/db.ts` — `Idea` interface, `createDb()`, `getAllIdeas()`, `createIdea()`, `incrementVote()`; uses `bun:sqlite`, RETURNING clause for insert
- `frontend/src/rate-limit.ts` — `createRateLimiter()` factory (per-instance store, not module-level singleton); sliding-window, configurable max/window
- `frontend/src/api/ideas.ts` — pure HTTP handlers: `handleGetIdeas`, `handleCreateIdea`, `handleVoteIdea`; full validation with field-level 400 errors
- `frontend/src/server.ts` — `createServer(port?, dbPath?)` export; per-instance rate limiter; full router; static file serving via `Bun.file()`

### Frontend (Vanilla JS)
- `frontend/public/index.html` — complete HTML5 form (description/requesterName/nominatedSpeaker) + ideas list section
- `frontend/public/style.css` — mobile-first, AI Tinkerers Boston color palette (deep navy bg, purple accent), `.idea-card`, `.vote-btn`, `.empty-state`, `.loading`, inline `.error-msg`, `#form-feedback`
- `frontend/public/app.js` — DOMContentLoaded init, `getVotedIds()`/`markVoted()` localStorage helpers, `escapeHtml()` XSS safety, `renderCard()`/`renderIdeas()`/`loadIdeas()`, `handleSubmit()` with client-side validation, `handleVote()` with optimistic disable + rollback

### Tests
- `frontend/tests/api.test.ts` — 12 integration tests using `bun:test`; each isolated test creates its own `createServer(0, ':memory:')` to avoid rate limit bleed; covers: GET empty, POST all fields, POST null speaker, POST 400 cases, sort order, vote increment, 404 vote, end-to-end

### Data
- `frontend/data/.gitkeep` — keeps the data directory tracked; ideas.db gitignored

---

## Key Design Decisions

### Rate limiter as factory (deviation from original plan)
Original plan had a module-level singleton `Map`. This caused test failures because all `createServer(0, ':memory:')` calls in tests shared the same rate limit state. IP `127.0.0.1` hit the 5/min submit limit after 5 POST tests and blocked subsequent tests.

**Fix**: `createRateLimiter()` factory — each call returns a closure over a fresh `Map`. `createServer()` calls `createRateLimiter()` once, binding the limiter to that server instance. Production behavior is identical (one server = one limiter), tests get full isolation.

---

## Workflow Script Results

| Script | Result |
|--------|--------|
| `install-deps.sh` | ✅ `---DEPS OK---` |
| `build.sh` | ✅ `---BUILD OK---` |
| `typecheck.sh` | ✅ `---TYPECHECK OK---` |
| `test.sh` | ✅ `---TESTS OK---` (12 pass, 0 fail) |

---

## Acceptance Criteria Coverage

### idea-submission ✅
- Form has textarea (max 500), name input (max 100), optional speaker input (max 100)
- Character counter on description
- Client-side validation with inline errors
- POST /api/ideas → 201 + full Idea object
- POST /api/ideas → 400 on missing/empty required fields
- POST /api/ideas → 400 when description > 500 chars
- Form clears + success message on submit
- `loadIdeas()` re-fetches list after submission

### idea-listing ✅
- GET /api/ideas → 200 + JSON array
- Sorted: votes DESC, createdAt DESC
- Each card: description, requesterName, nominatedSpeaker (if set), vote count, date
- Empty state message when no ideas
- `nominatedSpeaker` row hidden when null (conditional HTML in renderCard)

### idea-voting ✅
- Upvote increments by 1
- Optimistic: button disabled before response
- POST /api/ideas/:id/vote → 200 + updated Idea
- POST /api/ideas/:id/vote → 404 for non-existent id
- Button re-enabled on error (rollback)
- localStorage `voted_ideas` key prevents duplicate votes
- Vote state reflected on page load
- Vote state persists across reloads
