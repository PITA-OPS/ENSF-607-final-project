# PATCH — Update Certain Event Details (Lite API)

A minimal, single-file implementation allowing organizers to **partially update their own events**.

## Endpoints

| Method | Endpoint | Auth | Notes |
|-------|---------|------|------|
| POST | /api/users/register | ❌ | Minimal user bootstrap |
| POST | /api/users/login | ❌ | Returns JWT |
| GET | /api/organizers/me/events | ✅ | See my events |
| POST | /api/dev/seed-event | ✅ | Quickly create an event for testing |
| **PATCH** | **/api/events/:eventId** | ✅ | **Organizer-only** partial update of: `title`, `description`, `category`, `startsAt`, `endsAt`, `location` |

### Validation & Rules
- Must be the **owning organizer** of the event.
- **Canceled** events cannot be updated (`409 Conflict`).
- If `startsAt` / `endsAt` provided:
  - Must be ISO-8601 UTC (e.g., `2025-01-01T10:00:00Z`)
  - `endsAt` must be **after or equal to** `startsAt`.

### Request Example
```
PATCH /api/events/1
Authorization: Bearer <token>
Content-Type: application/json

{
  "title": "Updated Title",
  "description": "New description",
  "startsAt": "2026-01-01T10:00:00Z",
  "endsAt": "2026-01-01T12:00:00Z",
  "location": "New venue"
}
```

### Response Example (200)
```json
{
  "message": "Event updated",
  "event": {
    "eventId": 1,
    "organizerId": 1,
    "title": "Updated Title",
    "description": "New description",
    "category": "general",
    "startsAt": "2026-01-01T10:00:00Z",
    "endsAt": "2026-01-01T12:00:00Z",
    "location": "New venue",
    "status": "scheduled"
  }
}
```

## Quickstart
```bash
npm i express cors better-sqlite3 jsonwebtoken bcryptjs dotenv
node update-event-server.mjs
# -> Update Event API running on :4000
```

## Test Flow
```bash
# Register
curl -X POST localhost:4000/api/users/register -H "Content-Type: application/json"   -d '{"name":"Peter","email":"p@example.com","password":"secret"}'

# Login
TOKEN=$(curl -s -X POST localhost:4000/api/users/login -H "Content-Type: application/json"   -d '{"email":"p@example.com","password":"secret"}' | jq -r .token)

# Seed event
EVENT_ID=$(curl -s -X POST localhost:4000/api/dev/seed-event -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json"   -d '{"title":"AI Meetup"}' | jq -r .event.eventId)

# Update event
curl -X PATCH localhost:4000/api/events/$EVENT_ID -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json"   -d '{"title":"AI Meetup 2.0","location":"Downtown","startsAt":"2026-01-01T10:00:00Z","endsAt":"2026-01-01T12:00:00Z"}'

# Verify
curl -H "Authorization: Bearer $TOKEN" localhost:4000/api/organizers/me/events | jq .
```
