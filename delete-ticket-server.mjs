// delete-ticket-server.mjs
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
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tickets (
  ticketId INTEGER PRIMARY KEY AUTOINCREMENT,
  userId INTEGER NOT NULL REFERENCES users(userId) ON DELETE CASCADE,
  eventId INTEGER NOT NULL REFERENCES events(eventId) ON DELETE CASCADE,
  purchasedAt TEXT DEFAULT CURRENT_TIMESTAMP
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

app.post("/api/dev/seed-event", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });

    const { title = "Sample Event", description = null, startsAt, endsAt, location = "Online" } = req.body || {};
    const s = startsAt || new Date(Date.now() + 3600_000).toISOString();
    const e = endsAt || new Date(Date.now() + 7200_000).toISOString();

    const info = db.prepare("INSERT INTO events (organizerId, title, description, startsAt, endsAt, location) VALUES (?, ?, ?, ?, ?, ?)")
      .run(organizer.organizerId, title, description, s, e, location);

    const event = db.prepare("SELECT * FROM events WHERE eventId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Seeded event", event });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed event" });
  }
});

app.post("/api/dev/seed-ticket", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    let { eventId } = req.body || {};

    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });

    if (!eventId) {
      const existingEvent = db.prepare("SELECT * FROM events WHERE organizerId = ? ORDER BY eventId DESC").get(organizer.organizerId);
      if (existingEvent) {
        eventId = existingEvent.eventId;
      } else {
        const s = new Date(Date.now() + 3600_000).toISOString();
        const e = new Date(Date.now() + 7200_000).toISOString();
        const info = db.prepare("INSERT INTO events (organizerId, title, startsAt, endsAt, location) VALUES (?, ?, ?, ?, ?)")
          .run(organizer.organizerId, "Seeded Event", s, e, "Online");
        eventId = info.lastInsertRowid;
      }
    }

    const info = db.prepare("INSERT INTO tickets (userId, eventId) VALUES (?, ?)").run(userId, eventId);
    const ticket = db.prepare("SELECT * FROM tickets WHERE ticketId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Seeded ticket", ticket });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed ticket" });
  }
});

app.delete("/api/tickets/:ticketId", requireAuth, (req, res) => {
  try {
    const requesterId = req.user.userId;
    const ticketId = parseInt(req.params.ticketId);
    if (!Number.isInteger(ticketId)) return res.status(400).json({ error: "Invalid ticketId" });

    const row = db.prepare(`
      SELECT t.ticketId, t.userId as ticketUserId, t.eventId,
             e.organizerId, o.userId as organizerUserId
      FROM tickets t
      LEFT JOIN events e ON e.eventId = t.eventId
      LEFT JOIN organizers o ON o.organizerId = e.organizerId
      WHERE t.ticketId = ?
    `).get(ticketId);

    if (!row) return res.status(404).json({ error: "Ticket not found" });

    const isOwner = row.ticketUserId === requesterId;
    const isOrganizer = row.organizerUserId === requesterId;
    if (!isOwner && !isOrganizer) return res.status(403).json({ error: "Forbidden" });

    db.prepare("DELETE FROM tickets WHERE ticketId = ?").run(ticketId);
    res.json({ message: "Ticket deleted", ticketId, deletedBy: requesterId });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to delete ticket" });
  }
});

app.get("/api/docs", (_, res) => {
  res.type("text/plain").send(`
Delete Ticket API (Lite)
-----------------------
Auth:
  - POST /api/users/register
  - POST /api/users/login -> { token }

Dev:
  - POST /api/dev/seed-event   (Bearer token)
  - POST /api/dev/seed-ticket  (Bearer token)

Core:
  - DELETE /api/tickets/:ticketId   (Bearer token)
    Authorized: ticket owner OR event organizer user
`);
});

app.listen(PORT, () => console.log("Delete Ticket API running on :" + PORT));
