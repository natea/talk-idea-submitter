# Review Log

## Summary

Full review of `frontend/` against all specs in `openspec/changes/talk-idea-submitter/`. All 12 tests pass and typecheck is clean both before and after the fix.

---

## Files Reviewed

- `openspec/changes/talk-idea-submitter/design.md`
- `openspec/changes/talk-idea-submitter/proposal.md`
- `openspec/changes/talk-idea-submitter/tasks.md`
- `openspec/changes/talk-idea-submitter/specs/idea-submission/spec.md`
- `openspec/changes/talk-idea-submitter/specs/idea-listing/spec.md`
- `openspec/changes/talk-idea-submitter/specs/idea-voting/spec.md`
- `frontend/src/server.ts`
- `frontend/src/db.ts`
- `frontend/src/api/ideas.ts`
- `frontend/src/rate-limit.ts`
- `frontend/public/index.html`
- `frontend/public/app.js`
- `frontend/public/style.css`
- `frontend/tests/api.test.ts`
- `frontend/package.json`
- `frontend/tsconfig.json`

---

## 1. Correctness ✅

All acceptance criteria met:

**idea-submission:**
- Form has description (textarea, maxlength 500, required), requesterName (input, maxlength 100, required), nominatedSpeaker (input, maxlength 100, optional).
- Client-side validation fires before submission; errors shown per field.
- `POST /api/ideas` returns 201 + full idea object (`id`, `description`, `requesterName`, `nominatedSpeaker`, `votes`, `createdAt`).
- Returns 400 with error message for empty description, missing requesterName, or over-length fields.
- On success the form clears and a success message is shown; `loadIdeas()` is called to refresh the list.
- nominatedSpeaker stored as `null` when omitted.

**idea-listing:**
- Each card displays description, requesterName, nominatedSpeaker (omitted if null), vote count, formatted date.
- Empty-state message shown when no ideas exist.
- `GET /api/ideas` returns 200 + JSON array sorted `votes DESC, createdAt DESC` (SQL ORDER BY clause in `db.ts`).

**idea-voting:**
- Vote button shows ▲, is disabled and styled `.voted` if already voted.
- Click posts to `POST /api/ideas/:id/vote`, updates count from response, marks ID in localStorage.
- Vote state read from localStorage on `renderCard` — persists across reloads.
- `POST /api/ideas/:id/vote` returns 200 + updated idea, or 404 for unknown ID.
- Optimistic disable on click; rollback (re-enable) on non-200 or network error.

---

## 2. Security ✅ (one fix applied)

| Check | Result |
|-------|--------|
| Hardcoded secrets | None found |
| Authentication | N/A — zero-auth is a stated design decision |
| CORS | N/A — same-origin (server serves both API and static files) |
| XSS | `escapeHtml()` applied to all user-supplied strings before innerHTML injection |
| SQL injection | All DB queries use parameterized `?` placeholders |
| Rate limiting | IP-based in-memory rate limiter on both POST endpoints |

**Bug fixed — `getIp` IP extraction** (`frontend/src/server.ts`):

Previously, `getIp` fell back to the hardcoded string `"127.0.0.1"` when no `X-Forwarded-For` header was present (e.g. direct connections in development, or behind a proxy that strips that header). This caused all such connections to share a single rate-limit bucket, rendering rate limiting ineffective for direct access.

**Fix:** Pass the Bun `Server` instance to `getIp` and use `server.requestIP(req)?.address` as the fallback before the final `"127.0.0.1"` sentinel.

```diff
-function getIp(req: Request): string {
-  return (
-    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "127.0.0.1"
-  );
-}
+function getIp(req: Request, server: Bun.Server<undefined>): string {
+  return (
+    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
+    server.requestIP(req)?.address ??
+    "127.0.0.1"
+  );
+}

 // in Bun.serve fetch handler:
-async fetch(req) {
+async fetch(req, server) {
   ...
-  const ip = getIp(req);
+  const ip = getIp(req, server);
```

---

## 3. Simplicity ✅

No over-engineering found. The code is appropriately minimal:
- One Bun process, no build step for serving.
- `rate-limit.ts` uses a plain `Map`; factory pattern is there purely for test isolation (each test server gets its own store) — justified and minimal.
- Vanilla JS frontend — no framework, no bundler.
- All three API handlers are short and straightforward.

---

## 4. Completeness ✅

All tasks from `tasks.md` are implemented. All acceptance-criteria scenarios from all three spec files are covered by the test suite (12 tests across GET list, POST create, sort order, vote, 404 vote, and end-to-end).

---

## 5. Consistency ✅

- `Idea` TypeScript interface in `db.ts` exactly matches the JSON shape described in specs (`id`, `description`, `requesterName`, `nominatedSpeaker`, `votes`, `createdAt`).
- Frontend `renderCard` JSDoc shape matches the same fields.
- API route patterns in `server.ts` match the design doc exactly (`GET /api/ideas`, `POST /api/ideas`, `POST /api/ideas/:id/vote`).
- HTTP status codes consistent throughout (201 create, 200 vote/list, 400 validation, 404 not found, 429 rate limit).

---

## Changes Made

| File | Change |
|------|--------|
| `frontend/src/server.ts` | Fixed `getIp` to accept `Bun.Server<undefined>` and use `server.requestIP(req)?.address` as fallback before `"127.0.0.1"`. Updated `fetch` handler signature to `(req, server)` and threaded `server` through to `getIp`. |
