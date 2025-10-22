// cancel-event-server.mjs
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
  startsAt TEXT NOT NULL,
  endsAt TEXT NOT NULL,
  location TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled',
  cancelReason TEXT,
  canceledAt TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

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

const app = express();
app.use(cors());
app.use(express.json());

app.post("/api/users/register", (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: "name, email, password are required" });
    const existing = db.prepare("SELECT userId FROM users WHERE email = ?").get(email);
    if (existing) return res.status(400).json({ error: "User already exists" });
    const hashed = bcrypt.hashSync(password, 10);
    const info = db.prepare("INSERT INTO users (name, email, password) VALUES (?, ?, ?)").run(name, email, hashed);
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

app.post("/api/dev/seed-event", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });
    const { title = "Sample Event", description = null, startsAt, endsAt, location = "Online" } = req.body || {};
    const s = startsAt || new Date(Date.now() + 3600_000).toISOString();
    const e = endsAt || new Date(Date.now() + 7200_000).toISOString();
    const info = db.prepare("INSERT INTO events (organizerId, title, description, startsAt, endsAt, location, status) VALUES (?, ?, ?, ?, ?, ?, 'scheduled')")
      .run(organizer.organizerId, title, description, s, e, location);
    const event = db.prepare("SELECT * FROM events WHERE eventId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Seeded event", event });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed event" });
  }
});

app.post("/api/events/:eventId/cancel", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const eventId = parseInt(req.params.eventId);
    if (!Number.isInteger(eventId)) return res.status(400).json({ error: "Invalid eventId" });
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });
    const event = db.prepare("SELECT * FROM events WHERE eventId = ?").get(eventId);
    if (!event) return res.status(404).json({ error: "Event not found" });
    if (event.organizerId !== organizer.organizerId) return res.status(403).json({ error: "Forbidden: not your event" });

    if (event.status === "canceled") {
      return res.json({ message: "Event already canceled", event });
    }
    const reason = (req.body && typeof req.body.reason === "string" && req.body.reason.trim()) ? req.body.reason.trim() : null;
    const canceledAt = new Date().toISOString();
    db.prepare("UPDATE events SET status = 'canceled', cancelReason = ?, canceledAt = ?, updated_at = CURRENT_TIMESTAMP WHERE eventId = ?")
      .run(reason, canceledAt, eventId);
    const updated = db.prepare("SELECT * FROM events WHERE eventId = ?").get(eventId);
    res.json({ message: "Event canceled", event: updated });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to cancel event" });
  }
});

app.get("/api/docs", (_, res) => {
  res.type("text/plain").send(`
Cancel Event API
----------------
Auth:
  - POST /api/users/register
  - POST /api/users/login -> { token }

Organizer:
  - GET /api/organizers/me/events              (Bearer token) — list my events

Core:
  - POST /api/events/:eventId/cancel           (Bearer token) — cancel an event I own
    Body: { "reason": "optional text" }

Dev:
  - POST /api/dev/seed-event                   (Bearer token) — create a test event
`);
});

app.listen(PORT, () => console.log("Cancel Event API running on :" + PORT));
