# GET Recommended Events API (Lite Version)

Lightweight single-file API for serving recommended events, using Express + better-sqlite3.
This design matches the "MindPlanner Lite" architecture (no external DB needed).

## Endpoints

| Method | Endpoint | Auth | Description |
|---------|-----------|------|-------------|
| POST | /api/users/register | ❌ | Register a test user |
| POST | /api/users/login | ❌ | Get a JWT token |
| GET | /api/events/recommended | ❌ | Public recommended events |
| GET | /api/users/me/recommended-events | ✅ | Personalized events excluding user's owned tickets |
| POST | /api/dev/seed-event | ❌ | Quickly seed an event |
| GET | /api/docs | ❌ | Plain-text API documentation |

## Quickstart

```bash
npm i express cors better-sqlite3 jsonwebtoken bcryptjs dotenv
node recommended-events-server.mjs
```

Then open [http://localhost:4000/api/docs](http://localhost:4000/api/docs)

## Example Usage

```bash
# Register
curl -X POST localhost:4000/api/users/register -H "Content-Type: application/json"   -d '{"name":"Peter","email":"p@example.com","password":"secret"}'

# Login
TOKEN=$(curl -s -X POST localhost:4000/api/users/login -H "Content-Type: application/json"   -d '{"email":"p@example.com","password":"secret"}' | jq -r .token)

# Seed an event
curl -X POST localhost:4000/api/dev/seed-event -H "Content-Type: application/json"   -d '{"title":"AI Summit Calgary","category":"tech"}'

# Get recommended events
curl localhost:4000/api/events/recommended

# Get personalized recommended events
curl -H "Authorization: Bearer $TOKEN" localhost:4000/api/users/me/recommended-events
```
