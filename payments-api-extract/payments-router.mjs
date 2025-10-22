// payments-router.mjs
// Reusable router for "GET User Payments" endpoints.
// Usage (modular): call registerPaymentsApi({ app, db, requireAuth, base: "/api" })
// - app: Express instance
// - db:  better-sqlite3 (or compatible) instance with a 'payments' table
// - requireAuth: middleware that sets req.user = { userId }
// This module does not create tables; bring your own schema.

import express from "express";

/**
 * Registers payments routes:
 *   GET {base}/users/me/payments
 *   GET {base}/users/:userId/payments  (self-guarded)
 */
export function registerPaymentsApi({ app, db, requireAuth, base = "/api" }) {
  if (!app || !db || !requireAuth) {
    throw new Error("registerPaymentsApi requires { app, db, requireAuth }");
  }
  const router = express.Router();

  // GET /users/me/payments (auth)
  router.get("/users/me/payments", requireAuth, (req, res) => {
    try {
      const { userId } = req.user;
      const limit = Math.min(parseInt(req.query.limit || "20"), 100);
      const offset = parseInt(req.query.offset || "0");
      const status = req.query.status;

      const totalRow = status
        ? db.prepare("SELECT COUNT(*) as c FROM payments WHERE userId = ? AND status = ?").get(userId, status)
        : db.prepare("SELECT COUNT(*) as c FROM payments WHERE userId = ?").get(userId);

      const payments = status
        ? db.prepare(
            "SELECT * FROM payments WHERE userId = ? AND status = ? ORDER BY datetime(created_at) DESC LIMIT ? OFFSET ?"
          ).all(userId, status, limit, offset)
        : db.prepare(
            "SELECT * FROM payments WHERE userId = ? ORDER BY datetime(created_at) DESC LIMIT ? OFFSET ?"
          ).all(userId, limit, offset);

      res.json({
        userId,
        total: Number(totalRow?.c || 0),
        count: payments.length,
        limit,
        offset,
        status: status || null,
        payments
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to fetch payments" });
    }
  });

  // GET /users/:userId/payments (auth, self-guard only)
  router.get("/users/:userId/payments", requireAuth, (req, res) => {
    try {
      const paramUserId = parseInt(req.params.userId);
      if (!paramUserId) return res.status(400).json({ error: "Invalid userId" });
      if (paramUserId !== req.user.userId) return res.status(403).json({ error: "Forbidden" });

      const limit = Math.min(parseInt(req.query.limit || "20"), 100);
      const offset = parseInt(req.query.offset || "0");
      const status = req.query.status;

      const totalRow = status
        ? db.prepare("SELECT COUNT(*) as c FROM payments WHERE userId = ? AND status = ?").get(paramUserId, status)
        : db.prepare("SELECT COUNT(*) as c FROM payments WHERE userId = ?").get(paramUserId);

      const payments = status
        ? db.prepare(
            "SELECT * FROM payments WHERE userId = ? AND status = ? ORDER BY datetime(created_at) DESC LIMIT ? OFFSET ?"
          ).all(paramUserId, status, limit, offset)
        : db.prepare(
            "SELECT * FROM payments WHERE userId = ? ORDER BY datetime(created_at) DESC LIMIT ? OFFSET ?"
          ).all(paramUserId, limit, offset);

      res.json({
        userId: paramUserId,
        total: Number(totalRow?.c || 0),
        count: payments.length,
        limit,
        offset,
        status: status || null,
        payments
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Failed to fetch payments" });
    }
  });

  app.use(base, router);
}
