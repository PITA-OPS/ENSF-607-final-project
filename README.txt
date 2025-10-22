# Delete Ticket API (Lite, single-file)

## Endpoints
- POST /api/users/register
- POST /api/users/login
- POST /api/dev/seed-event
- POST /api/dev/seed-ticket
- DELETE /api/tickets/:ticketId    (Bearer token, owner or organizer)

## Quickstart
npm i express cors better-sqlite3 jsonwebtoken bcryptjs dotenv
node delete-ticket-server.mjs
# -> Delete Ticket API running on :4000
