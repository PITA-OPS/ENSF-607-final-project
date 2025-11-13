# Verify Ticket API (Lite, single-file)

## Endpoints
- POST /api/users/register
- POST /api/users/login
- POST /api/dev/seed-event
- POST /api/dev/seed-ticket
- GET  /api/tickets/:ticketId
- POST /api/tickets/:ticketId/verify
- POST /api/tickets/:ticketId/unverify

## Quickstart
npm i express cors better-sqlite3 jsonwebtoken bcryptjs dotenv
node verify-ticket-server.mjs
# -> Verify Ticket API running on :4000
