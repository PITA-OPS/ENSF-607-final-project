// backend/routes/eventRoutes.createEvent.js
import { Router } from "express";
import { createEvent } from "../controllers/EventController.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.post("/events", requireAuth, createEvent);

export default router;
