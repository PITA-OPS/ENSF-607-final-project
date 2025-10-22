// payments-server.mjs
// Standalone server exposing just the "GET User Payments" endpoints.
// Uses Express + better-sqlite3 + JWT + bcryptjs (only for user auth demo).
// This file auto-creates minimal tables (users, payments) for quick testing.

import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import dotenv from "dotenv";
import { registerPaymentsApi } from "./payments-router.mjs";

dotenv.config();

const SECRET = process.env.JWT_SECRET || "mindplanner_secret";
const DB_FILE = process.env.DB_FILE || "mindplanner.db";
const PORT = process.env.PORT || 4000;

// --- DB bootstrap (SQLite) ---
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
CREATE TABLE IF NOT EXISTS payments (
  paymentId INTEGER PRIMARY KEY AUTOINCREMENT,
  userId INTEGER NOT NULL REFERENCES users(userId) ON DELETE CASCADE,
  amount NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending', -- pending|succeeded|failed|refunded
  method TEXT,
  reference TEXT UNIQUE,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

// --- auth middleware ---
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

// --- app ---
const app = express();
app.use(cors());
app.use(express.json());

// minimal auth endpoints to obtain a token (for testing the payments API)
app.post("/api/users/register", (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ error: "name, email, and password are required" });
    const existing = db.prepare("SELECT userId FROM users WHERE email = ?").get(email);
    if (existing) return res.status(400).json({ error: "User already exists" });
    const hashed = bcrypt.hashSync(password, 10);
    const info = db.prepare("INSERT INTO users (name, email, password) VALUES (?, ?, ?)").run(name, email, hashed);
    const user = db.prepare("SELECT userId, name, email, created_at, updated_at FROM users WHERE userId = ?").get(info.lastInsertRowid);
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

// mount payments API
registerPaymentsApi({ app, db, requireAuth, base: "/api" });

// optional: a quick seed endpoint to add a sample payment
app.post("/api/dev/seed-payment", requireAuth, (req, res) => {
  try {
    const { userId } = req.user;
    const { amount = 49.99, currency = "CAD", status = "succeeded", method = "card", reference = null } = req.body || {};
    const info = db.prepare(
      "INSERT INTO payments (userId, amount, currency, status, method, reference) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(userId, amount, currency, status, method, reference);
    const p = db.prepare("SELECT * FROM payments WHERE paymentId = ?").get(info.lastInsertRowid);
    res.status(201).json({ message: "Seeded payment", payment: p });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to seed payment" });
  }
});

app.get("/api/docs", (_, res) => {
  res.type("text/plain").send(`
GET User Payments API (Standalone)
----------------------------------
Auth:
  - POST /api/users/register  -> create user
  - POST /api/users/login     -> returns { token }

Endpoints:
  - GET /api/users/me/payments          (Bearer token required) ?limit&offset&status
  - GET /api/users/:userId/payments     (Bearer token required; only self)

Dev helper:
  - POST /api/dev/seed-payment          (Bearer token required) -> quickly add a payment for testing

Query params:
  - limit: integer (default 20, max 100)
  - offset: integer (default 0)
  - status: pending|succeeded|failed|refunded
`);
});

app.listen(PORT, () => console.log("Payments API server running on :" + PORT));
