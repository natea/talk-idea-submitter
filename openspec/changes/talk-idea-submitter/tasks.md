## 1. Project Setup

- [ ] 1.1 Initialize Bun project with package.json and tsconfig.json
- [ ] 1.2 Create SQLite database schema (ideas table: id, description, requesterName, nominatedSpeaker, votes, createdAt)
- [ ] 1.3 Create database initialization module that creates table on first run

## 2. API Implementation

- [ ] 2.1 Create Bun HTTP server with routing for API and static files
- [ ] 2.2 Implement `POST /api/ideas` — validate input, insert into SQLite, return created idea as JSON
- [ ] 2.3 Implement `GET /api/ideas` — query all ideas sorted by votes desc, createdAt desc, return JSON array
- [ ] 2.4 Implement `POST /api/ideas/:id/vote` — increment vote count, return updated idea or 404

## 3. Frontend

- [ ] 3.1 Create index.html with submission form (description textarea, requester name input, nominated speaker input) and idea list container
- [ ] 3.2 Style with CSS — clean, mobile-friendly layout with AI Tinkerers branding colors
- [ ] 3.3 Implement form submission via fetch to POST /api/ideas with validation and success/error feedback
- [ ] 3.4 Implement idea list rendering — fetch from GET /api/ideas and display cards with all fields
- [ ] 3.5 Implement upvote button with localStorage-based dedup and optimistic UI update
- [ ] 3.6 Add empty state message when no ideas exist

## 4. Integration

- [ ] 4.1 Wire static file serving for index.html, CSS, and JS from the Bun server
- [ ] 4.2 Add basic rate limiting on POST endpoints (IP-based, simple in-memory counter)
- [ ] 4.3 End-to-end test: submit idea, verify it appears in list, vote on it, verify count updates
