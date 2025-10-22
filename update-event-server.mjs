
// update-event-server.mjs
// MindPlanner Lite — PATCH update certain event details (single file)
// Tech: Express + SQLite (better-sqlite3) + JWT + bcryptjs
// Focus: Organizer can partially update fields on their own event.
// Run: npm i express cors better-sqlite3 jsonwebtoken bcryptjs dotenv && node update-event-server.mjs

import express from "express";
import cors from "cors";
import Database from "better-sqlite3";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config();

const PORT = process.env.PORT || 4000;
const SECRET = process.env.JWT_SECRET || "mindplanner_secret";
const DB_FILE = process.env.DB_FILE || "mindplanner.db";

// ---------------- DB Bootstrap ----------------
const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  userId INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS organizers (
  organizerId INTEGER PRIMARY KEY AUTOINCREMENT,
  userId INTEGER NOT NULL REFERENCES users(userId) ON DELETE CASCADE,
  organizationName TEXT NOT NULL DEFAULT 'My Organization',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS events (
  eventId INTEGER PRIMARY KEY AUTOINCREMENT,
  organizerId INTEGER NOT NULL REFERENCES organizers(organizerId) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  startsAt TEXT NOT NULL,
  endsAt TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled', -- scheduled|canceled
  cancelReason TEXT,
  canceledAt TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// --------------- Helpers ---------------
function requireAuth(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    const payload = jwt.verify(token, SECRET);
    req.user = { userId: payload.userId };
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

function isISODate(value) {
  if (typeof value !== "string") return false;
  // Simple ISO 8601 check
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value);
}

// --------------- App --------------------
const app = express();
app.use(cors());
app.use(express.json());

// -------- Auth minimal (register/login) --------
app.post("/api/users/register", (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: "name, email, password are required" });
    const existing = db.prepare("SELECT userId FROM users WHERE email = ?").get(email);
    if (existing) return res.status(400).json({ error: "User already exists" });
    const hashed = bcrypt.hashSync(password, 10);
    const info = db.prepare("INSERT INTO users (name, email, password) VALUES (?, ?, ?)").run(name, email, hashed);
    // auto provision organizer
    db.prepare("INSERT INTO organizers (userId, organizationName) VALUES (?, ?)").run(info.lastInsertRowid, "My Organization");
    const user = db.prepare("SELECT userId, name, email, created_at FROM users WHERE userId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "User registered successfully", user });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Registration failed" });
  }
});

app.post("/api/users/login", (req, res) => {
  try {
    const { email, password } = req.body || {};
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user) return res.status(404).json({ error: "User not found" });
    const ok = bcrypt.compareSync(password, user.password);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });
    const token = jwt.sign({ userId: user.userId }, SECRET, { expiresIn: "2h" });
    res.json({ message: "Login successful", token });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Login failed" });
  }
});

// -------- Organizer: list my events --------
app.get("/api/organizers/me/events", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });
    const events = db.prepare("SELECT * FROM events WHERE organizerId = ? ORDER BY datetime(startsAt) DESC").all(organizer.organizerId);
    res.json({ organizerId: organizer.organizerId, count: events.length, events });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch organizer events" });
  }
});

// -------- Dev seed event (for quick testing) --------
app.post("/api/dev/seed-event", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });

    const { title = "Sample Event", description = null, category = "general", startsAt, endsAt, location = "Online" } = req.body || {};
    const s = startsAt || new Date(Date.now() + 3600_000).toISOString();
    const e = endsAt || new Date(Date.now() + 7200_000).toISOString();

    const info = db.prepare(`
      INSERT INTO events (organizerId, title, description, category, startsAt, endsAt, location, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled')
    `).run(organizer.organizerId, title, description, category, s, e, location);

    const event = db.prepare("SELECT * FROM events WHERE eventId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Seeded event", event });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed event" });
  }
});

// -------- PATCH: update certain event details --------
// PATCH /api/events/:eventId
// Body can include any of: title, description, category, startsAt, endsAt, location
// Rules:
//  - Must be organizer of the event
//  - Cannot update a canceled event
//  - If startsAt/endsAt provided, must be valid ISO strings and endsAt >= startsAt
app.patch("/api/events/:eventId", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const eventId = parseInt(req.params.eventId);
    if (!Number.isInteger(eventId)) return res.status(400).json({ error: "Invalid eventId" });

    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });

    const event = db.prepare("SELECT * FROM events WHERE eventId = ?").get(eventId);
    if (!event) return res.status(404).json({ error: "Event not found" });
    if (event.organizerId !== organizer.organizerId) return res.status(403).json({ error: "Forbidden: not your event" });
    if (event.status === "canceled") return res.status(409).json({ error: "Cannot update a canceled event" });

    const allowed = ["title","description","category","startsAt","endsAt","location"];
    const payload = req.body || {};
    const fields = [];
    const values = [];

    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(payload, key)) {
        const val = payload[key];
        if (key === "title" && typeof val === "string" && !val.trim()) {
          return res.status(400).json({ error: "title cannot be empty" });
        }
        if ((key === "startsAt" || key === "endsAt") && val != null) {
          if (!isISODate(val)) return res.status(400).json({ error: `${key} must be ISO-8601 in UTC (e.g., 2025-01-01T10:00:00Z)` });
        }
        fields.push(`${key} = ?`);
        values.push(val);
      }
    }

    if (fields.length === 0) {
      return res.status(400).json({ error: "No valid fields to update" });
    }

    // If both new dates are provided (or one provided with the other from existing), validate range
    const newStarts = Object.prototype.hasOwnProperty.call(payload, "startsAt") ? payload.startsAt : event.startsAt;
    const newEnds   = Object.prototype.hasOwnProperty.call(payload, "endsAt")   ? payload.endsAt   : event.endsAt;
    if (newStarts && newEnds) {
      const s = new Date(newStarts).getTime();
      const e = new Date(newEnds).getTime();
      if (!(e >= s)) return res.status(400).json({ error: "endsAt must be after or equal to startsAt" });
    }

    // Add updated_at timestamp
    fields.push("updated_at = CURRENT_TIMESTAMP");

    const sql = `UPDATE events SET ${fields.join(", ")} WHERE eventId = ?`;
    values.push(eventId);
    db.prepare(sql).run(...values);

    const updated = db.prepare("SELECT * FROM events WHERE eventId = ?").get(eventId);
    res.json({ message: "Event updated", event: updated });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to update event" });
  }
});

// -------- Minimal docs --------
app.get("/api/docs", (_, res) => {
  res.type("text/plain").send(`
PATCH — Update Certain Event Details (Lite API)
-----------------------------------------------
Auth:
  POST /api/users/register  -> { name, email, password }
  POST /api/users/login     -> returns { token }

Organizer utilities:
  GET  /api/organizers/me/events                     (Bearer token) — list my events

Core:
  PATCH /api/events/:eventId                         (Bearer token) — partial update
    Body (any subset):
      {
        "title": "New Title",
        "description": "Optional text",
        "category": "tech|music|...",
        "startsAt": "YYYY-MM-DDTHH:MM:SSZ",
        "endsAt": "YYYY-MM-DDTHH:MM:SSZ",
        "location": "Venue name"
      }

Rules:
  - Only the owning organizer can update.
  - Canceled events cannot be updated (409).
  - If startsAt/endsAt are provided, they must be ISO 8601 and endsAt >= startsAt.

Dev:
  POST /api/dev/seed-event                           (Bearer token) — quickly create an event to test

Example flow:
  1) Register & login -> get token
  2) Seed an event -> note eventId
  3) Update it:
     curl -X PATCH http://localhost:${PORT}/api/events/1 \
       -H "Authorization: Bearer <TOKEN>" -H "Content-Type: application/json" \
       -d '{"title":"Updated Title","startsAt":"2026-01-01T10:00:00Z","endsAt":"2026-01-01T12:00:00Z"}'
`);
});

app.listen(PORT, () => console.log("Update Event API running on :" + PORT));
