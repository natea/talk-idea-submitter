## ADDED Requirements

### Requirement: Upvote a talk idea
The system SHALL allow users to upvote a talk idea by clicking a vote button on the idea card. The vote count SHALL increment by 1 and the UI SHALL update immediately.

#### Scenario: Successful upvote
- **WHEN** user clicks the upvote button on an idea with 3 votes
- **THEN** the vote count SHALL update to 4 and the button SHALL indicate the user has voted

#### Scenario: Prevent duplicate votes
- **WHEN** user has already voted on an idea and clicks the upvote button again
- **THEN** the system SHALL NOT increment the vote count and the button SHALL remain in the "already voted" state

### Requirement: Client-side vote tracking
The system SHALL store voted idea IDs in localStorage to prevent duplicate votes from the same browser. The vote button state SHALL reflect whether the user has already voted on each idea.

#### Scenario: Vote state persists across page reloads
- **WHEN** user votes on an idea and then reloads the page
- **THEN** the idea SHALL still show as "already voted" for that user

#### Scenario: New browser has no vote history
- **WHEN** a user visits from a new browser with no localStorage data
- **THEN** all ideas SHALL show as "not yet voted" with active upvote buttons

### Requirement: Vote via API
The system SHALL expose `POST /api/ideas/:id/vote` which increments the vote count for the specified idea and returns the updated idea.

#### Scenario: Valid vote
- **WHEN** a POST request is sent to `/api/ideas/1/vote`
- **THEN** the system SHALL return HTTP 200 with the updated idea showing incremented vote count

#### Scenario: Vote on nonexistent idea
- **WHEN** a POST request is sent to `/api/ideas/9999/vote` where idea 9999 does not exist
- **THEN** the system SHALL return HTTP 404
