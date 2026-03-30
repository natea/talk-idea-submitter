## ADDED Requirements

### Requirement: Submit a talk idea
The system SHALL provide a form with the following fields:
- **Description** (required, text area, max 500 characters): What the talk should cover
- **Requester Name** (required, text input, max 100 characters): Who is requesting this talk
- **Nominated Speaker** (optional, text input, max 100 characters): Suggested person to give the talk

The form SHALL validate that required fields are non-empty before submission.

#### Scenario: Successful submission with all fields
- **WHEN** user fills in description "How to build AI agents with Claude", requester name "Nate", and nominated speaker "Bobby"
- **THEN** the system SHALL create a new talk idea record, clear the form, display a success message, and the new idea SHALL appear in the idea listing

#### Scenario: Successful submission without nominated speaker
- **WHEN** user fills in description "Fine-tuning open source LLMs" and requester name "Alice" but leaves nominated speaker empty
- **THEN** the system SHALL create a new talk idea record with nominated speaker as null

#### Scenario: Submission with missing required fields
- **WHEN** user attempts to submit with an empty description or empty requester name
- **THEN** the system SHALL NOT create a record and SHALL display validation errors on the empty required fields

#### Scenario: Submission with overly long input
- **WHEN** user enters a description exceeding 500 characters
- **THEN** the system SHALL prevent submission and indicate the character limit

### Requirement: Talk idea persistence via API
The system SHALL expose `POST /api/ideas` accepting JSON body `{ description, requesterName, nominatedSpeaker? }`.
The endpoint SHALL return the created idea as JSON with `id`, `description`, `requesterName`, `nominatedSpeaker`, `votes`, and `createdAt` fields.

#### Scenario: Valid API creation
- **WHEN** a POST request is sent with `{ "description": "AI in healthcare", "requesterName": "Bob" }`
- **THEN** the system SHALL return HTTP 201 with the created idea including `id`, `votes: 0`, and `createdAt` timestamp

#### Scenario: Invalid API creation
- **WHEN** a POST request is sent with `{ "description": "" }` (missing requesterName, empty description)
- **THEN** the system SHALL return HTTP 400 with an error message
