// server.mjs
import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import dotenv from "dotenv";

dotenv.config();

const SECRET = process.env.JWT_SECRET || "mindplanner_secret";
const DB_FILE = process.env.DB_FILE || "mindplanner.db";

// --- DB setup (SQLite, file-based, auto-creates tables) ---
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
`);

// --- Minimal helpers ---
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

// --- App ---
const app = express();
app.use(cors());
app.use(express.json());

// --- USERS ---
// Register
app.post("/api/users/register", (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "name, email, and password are required" });
    }
    const existing = db.prepare("SELECT userId FROM users WHERE email = ?").get(email);
    if (existing) return res.status(400).json({ error: "User already exists" });

    const hashed = bcrypt.hashSync(password, 10);
    const info = db.prepare(
      "INSERT INTO users (name, email, password) VALUES (?, ?, ?)"
    ).run(name, email, hashed);

    // auto-provision organizer profile
    db.prepare("INSERT INTO organizers (userId, organizationName) VALUES (?, ?)")
      .run(info.lastInsertRowid, "My Organization");

    const user = db.prepare("SELECT userId, name, email, created_at, updated_at FROM users WHERE userId = ?")
      .get(info.lastInsertRowid);

    res.status(201).json({ message: "User registered successfully", user });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Registration failed" });
  }
});

// Login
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

// --- ORGANIZERS ---
// Get my events (JWT)
app.get("/api/organizers/me/events", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });

    const limit = Math.min(parseInt(req.query.limit || "20"), 100);
    const offset = parseInt(req.query.offset || "0");

    const events = db.prepare(
      "SELECT * FROM events WHERE organizerId = ? ORDER BY datetime(startsAt) DESC LIMIT ? OFFSET ?"
    ).all(organizer.organizerId, limit, offset);

    res.json({ organizerId: organizer.organizerId, count: events.length, events });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch organizer events" });
  }
});

// Get events by organizerId (public)
app.get("/api/organizers/:organizerId/events", (req, res) => {
  try {
    const organizerId = parseInt(req.params.organizerId);
    const org = db.prepare("SELECT organizerId FROM organizers WHERE organizerId = ?").get(organizerId);
    if (!org) return res.status(404).json({ error: "Organizer not found" });

    const limit = Math.min(parseInt(req.query.limit || "20"), 100);
    const offset = parseInt(req.query.offset || "0");

    const events = db.prepare(
      "SELECT * FROM events WHERE organizerId = ? ORDER BY datetime(startsAt) DESC LIMIT ? OFFSET ?"
    ).all(organizerId, limit, offset);

    res.json({ organizerId, count: events.length, events });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to fetch events" });
  }
});

// --- Optional: tiny seed endpoint for testing (remove in prod) ---
app.post("/api/dev/seed-event", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const organizer = db.prepare("SELECT * FROM organizers WHERE userId = ?").get(userId);
    if (!organizer) return res.status(404).json({ error: "Organizer profile not found" });
    const { title = "Sample Event", startsAt, endsAt, description = null, location = null } = req.body || {};

    const s = startsAt || new Date(Date.now() + 3600_000).toISOString();
    const e = endsAt || new Date(Date.now() + 7200_000).toISOString();

    const info = db.prepare(
      "INSERT INTO events (organizerId, title, description, startsAt, endsAt, location) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(organizer.organizerId, title, description, s, e, location);

    const ev = db.prepare("SELECT * FROM events WHERE eventId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Seeded", event: ev });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed event" });
  }
});

// --- Start ---
const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Lite API running on :${PORT}`));
