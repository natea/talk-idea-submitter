## Context

AI Tinkerers Boston needs a lightweight tool for community-driven talk idea submissions. There's no existing system — organizers currently rely on informal channels (Slack, email). This is a greenfield app with no legacy constraints.

The app must be simple to deploy, require no user accounts, and work well on mobile (people submit ideas on the go after meetups).

## Goals / Non-Goals

**Goals:**
- Single-page app that loads fast and works on mobile
- Zero-auth submission (lower friction = more ideas)
- Server-side persistence with SQLite (simple, no external DB needed)
- Upvoting to surface popular ideas
- Deployable as a single Bun process

**Non-Goals:**
- User authentication or accounts (out of scope for MVP)
- Admin panel for organizers (can query DB directly)
- Comments or discussion threads on ideas
- Speaker matching or scheduling
- Email notifications

## Decisions

### 1. Bun + TypeScript monolith
**Decision:** Single Bun server serving both API routes and static HTML/CSS/JS.
**Alternatives:** Next.js (too heavy), separate frontend/backend (unnecessary complexity), Python/Flask (user prefers TS/Bun).
**Rationale:** Bun has built-in SQLite, HTTP server, and static file serving. One process, one deploy target, minimal dependencies.

### 2. SQLite via bun:sqlite
**Decision:** Use Bun's built-in SQLite for persistence.
**Alternatives:** PostgreSQL (overkill), JSON file (no query capability), in-memory (data loss on restart).
**Rationale:** Zero-dependency persistence. Single file DB. Good enough for the expected volume (hundreds of ideas, not millions).

### 3. Vanilla HTML/CSS/JS frontend
**Decision:** No frontend framework. Plain HTML served by Bun with vanilla JS for interactivity.
**Alternatives:** React/Vue/Svelte (adds build step and complexity for a simple form + list).
**Rationale:** The UI is a form and a list. A framework would be overhead. Vanilla JS keeps the app simple and fast-loading.

### 4. localStorage-based vote dedup
**Decision:** Track which ideas a user has voted on in localStorage to prevent duplicate votes.
**Alternatives:** IP-based (unreliable with NAT), cookie-based (same as localStorage but less transparent), accounts (out of scope).
**Rationale:** Good enough for honest use. Not trying to prevent determined abuse — this is a community tool, not an election.

### 5. REST API shape
**Decision:**
- `GET /api/ideas` — list all ideas, sorted by votes (desc) then date (desc)
- `POST /api/ideas` — create a new idea
- `POST /api/ideas/:id/vote` — upvote an idea
**Rationale:** Simple CRUD. No pagination needed for MVP (unlikely to exceed a few hundred ideas).

## Risks / Trade-offs

- **No auth → spam risk** → Mitigation: Rate limiting on POST endpoints (basic IP-based). Can add CAPTCHA later if needed.
- **localStorage vote dedup is bypassable** → Acceptable for a community trust-based tool. Not worth the complexity of server-side tracking without accounts.
- **SQLite single-writer** → Not a concern at expected scale. Bun handles this well for low-concurrency writes.
- **No backup strategy** → The SQLite file can be copied. For MVP, this is manual. Could add scheduled backup later.
