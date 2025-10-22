# Cancel Event API (Lite, single-file)

Organizer can cancel their own event.

## Endpoints
- POST /api/users/register
- POST /api/users/login
- GET  /api/organizers/me/events
- POST /api/dev/seed-event
- POST /api/events/:eventId/cancel   (Bearer token, organizer must own event)

## Quickstart
npm i express cors better-sqlite3 jsonwebtoken bcryptjs dotenv
node cancel-event-server.mjs
# -> Cancel Event API running on :4000
