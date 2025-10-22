# MindPlanner Lite (Single-file API)

A **lightweight, functional** API in one file using **Express + SQLite (better-sqlite3) + JWT + bcryptjs**.

## Features
- `POST /api/users/register` — register (auto-creates organizer profile)
- `POST /api/users/login` — login → JWT
- `GET /api/organizers/me/events` — organizer's events (auth)
- `GET /api/organizers/:organizerId/events` — public events by organizer
- **Zero migrations** — tables are auto-created on first run
- **SQLite file** — defaults to `mindplanner.db`

## Quickstart
```bash
npm i
cp .env.example .env
npm run dev
# -> Lite API running on :4000
```

### Test flow
```bash
# Register
curl -X POST localhost:4000/api/users/register -H "Content-Type: application/json"   -d '{"name":"Peter","email":"p2@example.com","password":"secret"}'

# Login
TOKEN=$(curl -s -X POST localhost:4000/api/users/login -H "Content-Type: application/json"   -d '{"email":"p2@example.com","password":"secret"}' | jq -r .token)

# Seed an event (dev helper)
curl -X POST localhost:4000/api/dev/seed-event -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json"   -d '{"title":"AI Summit","location":"Calgary"}'

# View my events
curl -H "Authorization: Bearer $TOKEN" localhost:4000/api/organizers/me/events

# View by organizer id (replace 1 if needed)
curl localhost:4000/api/organizers/1/events
```

## Env
```
PORT=4000
JWT_SECRET=change_me
DB_FILE=mindplanner.db
```
