# GET User Payments API — Extracted

This package extracts the **GET user payments** endpoints into a **reusable router** and also provides a **standalone server**.

## Files
- `payments-router.mjs` — mountable router: `registerPaymentsApi({ app, db, requireAuth, base })`
- `payments-server.mjs` — standalone single-file server with minimal users + payments tables

## 1) Use as a router (mount into existing app)
```js
// app.mjs (example)
import express from "express";
import Database from "better-sqlite3";
import jwt from "jsonwebtoken";
import { registerPaymentsApi } from "./payments-router.mjs";

const SECRET = process.env.JWT_SECRET || "mindplanner_secret";
const app = express();
app.use(express.json());

// db (bring your own schema + connection)
const db = new Database("mindplanner.db");

// auth middleware (must set req.user = { userId })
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

// mount payments
registerPaymentsApi({ app, db, requireAuth, base: "/api" });

app.listen(4000, () => console.log("API on :4000"));
```

## 2) Run as a standalone server
```bash
node payments-server.mjs
# -> Payments API server running on :4000
```

### Test flow
```bash
# Register
curl -X POST localhost:4000/api/users/register -H "Content-Type: application/json"   -d '{"name":"Peter","email":"p@example.com","password":"secret"}'

# Login
TOKEN=$(curl -s -X POST localhost:4000/api/users/login -H "Content-Type: application/json"   -d '{"email":"p@example.com","password":"secret"}' | jq -r .token)

# Seed a payment (dev)
curl -X POST localhost:4000/api/dev/seed-payment -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json"   -d '{"amount":59.99,"currency":"CAD","status":"succeeded","method":"card"}'

# Get my payments
curl -H "Authorization: Bearer $TOKEN" localhost:4000/api/users/me/payments?limit=10

# Get payments by explicit user id (self-only)
curl -H "Authorization: Bearer $TOKEN" localhost:4000/api/users/1/payments
```
