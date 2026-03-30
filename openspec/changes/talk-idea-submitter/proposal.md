## Why

AI Tinkerers Boston hosts monthly meetups with live code demos, but there's no structured way for community members to suggest talk topics they'd like to see. Organizers lack signal on what the community cares about, and potential speakers don't know what topics have demand.

## What Changes

- Add a web form for submitting talk ideas (description, requester name, optional speaker nomination)
- Add a listing page showing all submitted ideas sorted by votes
- Add upvoting so the community can signal which ideas they most want to see
- Add server-side persistence so ideas survive across sessions
- Add a simple REST API backing the frontend

## Capabilities

### New Capabilities
- `idea-submission`: Form to submit a talk idea with required description, required requester name, and optional nominated speaker fields. Validates inputs and stores to backend.
- `idea-listing`: Displays all submitted talk ideas in a sortable list (by votes or recency). Shows description, requester, nominated speaker (if any), vote count, and submission date.
- `idea-voting`: Allows users to upvote talk ideas. One vote per idea per browser session (localStorage-based dedup). Vote count displayed on each idea.

### Modified Capabilities
<!-- No existing capabilities to modify — this is a greenfield app -->

## Impact

- New TypeScript/Bun web application (frontend + backend)
- SQLite database for persistence (via bun:sqlite)
- No external dependencies beyond Bun runtime
- Deployed as a single process serving both API and static assets
