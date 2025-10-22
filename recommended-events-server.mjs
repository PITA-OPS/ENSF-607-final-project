// recommended-events-server.mjs
// Lightweight Express + SQLite API exposing "GET Recommended Events" endpoints.
// Works standalone with better-sqlite3 and JWT auth (same style as MindPlanner Lite).

import express from "express";
import cors from "cors";
import Database from "better-sqlite3";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config();

const PORT = process.env.PORT || 4000;
const SECRET = process.env.JWT_SECRET || "mindplanner_secret";
const DB_FILE = process.env.DB_FILE || "recommended-events.db";

// ---------- Setup DB ----------
const db = new Database(DB_FILE);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  userId INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS events (
  eventId INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT,
  startsAt TEXT NOT NULL,
  endsAt TEXT NOT NULL,
  location TEXT
);
CREATE TABLE IF NOT EXISTS tickets (
  ticketId INTEGER PRIMARY KEY AUTOINCREMENT,
  userId INTEGER REFERENCES users(userId) ON DELETE CASCADE,
  eventId INTEGER REFERENCES events(eventId) ON DELETE CASCADE
);
`);

// ---------- Auth Helpers ----------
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

// ---------- Express App ----------
const app = express();
app.use(cors());
app.use(express.json());

// ---------- Basic Auth Routes ----------
app.post("/api/users/register", (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: "Missing required fields" });
    const existing = db.prepare("SELECT userId FROM users WHERE email = ?").get(email);
    if (existing) return res.status(400).json({ error: "User already exists" });
    const hashed = bcrypt.hashSync(password, 10);
    const info = db.prepare("INSERT INTO users (name, email, password) VALUES (?, ?, ?)").run(name, email, hashed);
    const user = db.prepare("SELECT userId, name, email FROM users WHERE userId = ?").get(info.lastInsertRowid);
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

// ---------- Seed Routes for Testing ----------
app.post("/api/dev/seed-event", (req, res) => {
  try {
    const { title, description, category, startsAt, endsAt, location } = req.body || {};
    const info = db.prepare("INSERT INTO events (title, description, category, startsAt, endsAt, location) VALUES (?, ?, ?, ?, ?, ?)")
      .run(title || "Sample Event", description || "Test", category || "general",
           startsAt || new Date().toISOString(),
           endsAt || new Date(Date.now() + 3600000).toISOString(),
           location || "Online");
    const event = db.prepare("SELECT * FROM events WHERE eventId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Event added", event });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed event" });
  }
});

// ---------- GET Recommended Events ----------
// Public endpoint based on popularity and start date
app.get("/api/events/recommended", (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit || "10"), 50);
    const days = Math.max(parseInt(req.query.days || "30"), 1);
    const fromISO = req.query.from || new Date().toISOString();
    const category = req.query.category;

    const to = new Date(fromISO);
    to.setDate(to.getDate() + days);
    const toISO = to.toISOString();

    let events;
    try {
      events = category
        ? db.prepare(`
            SELECT e.*, COALESCE(pop.c, 0) AS popularity
            FROM events e
            LEFT JOIN (SELECT eventId, COUNT(*) AS c FROM tickets GROUP BY eventId) AS pop
              ON pop.eventId = e.eventId
            WHERE datetime(e.startsAt) >= datetime(?) AND datetime(e.startsAt) <= datetime(?) AND e.category = ?
            ORDER BY popularity DESC, datetime(e.startsAt) ASC
            LIMIT ?
          `).all(fromISO, toISO, category, limit)
        : db.prepare(`
            SELECT e.*, COALESCE(pop.c, 0) AS popularity
            FROM events e
            LEFT JOIN (SELECT eventId, COUNT(*) AS c FROM tickets GROUP BY eventId) AS pop
              ON pop.eventId = e.eventId
            WHERE datetime(e.startsAt) >= datetime(?) AND datetime(e.startsAt) <= datetime(?)
            ORDER BY popularity DESC, datetime(e.startsAt) ASC
            LIMIT ?
          `).all(fromISO, toISO, limit);
    } catch {
      events = db.prepare(`
        SELECT e.*, 0 AS popularity FROM events e
        WHERE datetime(e.startsAt) >= datetime(?) AND datetime(e.startsAt) <= datetime(?)
        ORDER BY datetime(e.startsAt) ASC LIMIT ?
      `).all(fromISO, toISO, limit);
    }
    res.json({ from: fromISO, to: toISO, count: events.length, events });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch recommended events" });
  }
});

// Personalized endpoint excluding user's owned events
app.get("/api/users/me/recommended-events", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const limit = Math.min(parseInt(req.query.limit || "10"), 50);
    const days = Math.max(parseInt(req.query.days || "30"), 1);
    const fromISO = req.query.from || new Date().toISOString();
    const category = req.query.category;

    const to = new Date(fromISO);
    to.setDate(to.getDate() + days);
    const toISO = to.toISOString();

    let events;
    try {
      events = category
        ? db.prepare(`
            SELECT e.*, COALESCE(pop.c, 0) AS popularity
            FROM events e
            LEFT JOIN (SELECT eventId, COUNT(*) AS c FROM tickets GROUP BY eventId) AS pop
              ON pop.eventId = e.eventId
            WHERE datetime(e.startsAt) >= datetime(?) AND datetime(e.startsAt) <= datetime(?)
              AND e.category = ?
              AND NOT EXISTS (
                SELECT 1 FROM tickets ut WHERE ut.eventId = e.eventId AND ut.userId = ?
              )
            ORDER BY popularity DESC, datetime(e.startsAt) ASC
            LIMIT ?
          `).all(fromISO, toISO, category, userId, limit)
        : db.prepare(`
            SELECT e.*, COALESCE(pop.c, 0) AS popularity
            FROM events e
            LEFT JOIN (SELECT eventId, COUNT(*) AS c FROM tickets GROUP BY eventId) AS pop
              ON pop.eventId = e.eventId
            WHERE datetime(e.startsAt) >= datetime(?) AND datetime(e.startsAt) <= datetime(?)
              AND NOT EXISTS (
                SELECT 1 FROM tickets ut WHERE ut.eventId = e.eventId AND ut.userId = ?
              )
            ORDER BY popularity DESC, datetime(e.startsAt) ASC
            LIMIT ?
          `).all(fromISO, toISO, userId, limit);
    } catch {
      events = db.prepare(`
        SELECT e.*, 0 AS popularity FROM events e
        WHERE datetime(e.startsAt) >= datetime(?) AND datetime(e.startsAt) <= datetime(?)
        ORDER BY datetime(e.startsAt) ASC LIMIT ?
      `).all(fromISO, toISO, limit);
    }

    res.json({ userId, from: fromISO, to: toISO, count: events.length, events });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch personalized recommendations" });
  }
});

app.get("/api/docs", (_, res) => {
  res.type("text/plain").send(`
GET Recommended Events API
---------------------------
Auth:
  - POST /api/users/register
  - POST /api/users/login -> returns { token }

Endpoints:
  - GET /api/events/recommended
  - GET /api/users/me/recommended-events (requires Bearer token)

Query parameters:
  - limit: integer (default 10, max 50)
  - days: lookahead window (default 30)
  - from: ISO date (default now)
  - category: optional filter

Dev:
  - POST /api/dev/seed-event -> add a dummy event
`);
});

app.listen(PORT, () => console.log("Recommended Events API running on :" + PORT));
