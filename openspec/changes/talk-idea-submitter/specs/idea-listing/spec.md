## ADDED Requirements

### Requirement: Display all talk ideas
The system SHALL display all submitted talk ideas in a list view. Each idea SHALL show:
- Description text
- Requester name
- Nominated speaker (if provided), or omitted if not
- Current vote count
- Submission date (human-readable relative or absolute format)

#### Scenario: Ideas listed with all fields
- **WHEN** the page loads and there are submitted ideas in the database
- **THEN** the system SHALL display each idea with its description, requester name, nominated speaker (if any), vote count, and date

#### Scenario: Empty state
- **WHEN** the page loads and there are no submitted ideas
- **THEN** the system SHALL display an empty state message encouraging the user to submit the first idea

### Requirement: Ideas sorted by popularity
The system SHALL sort ideas by vote count (descending) as the default order. Ideas with the same vote count SHALL be sorted by creation date (newest first).

#### Scenario: Sort order reflects votes
- **WHEN** idea A has 5 votes and idea B has 10 votes
- **THEN** idea B SHALL appear above idea A in the listing

#### Scenario: Tiebreaker by date
- **WHEN** idea A and idea B both have 3 votes, but idea B was created more recently
- **THEN** idea B SHALL appear above idea A

### Requirement: List ideas via API
The system SHALL expose `GET /api/ideas` returning a JSON array of all ideas sorted by votes (desc) then createdAt (desc).

#### Scenario: Fetch all ideas
- **WHEN** a GET request is sent to `/api/ideas`
- **THEN** the system SHALL return HTTP 200 with a JSON array of idea objects
