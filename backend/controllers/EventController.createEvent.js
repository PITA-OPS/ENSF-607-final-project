// backend/controllers/EventController.createEvent.js
import db from "../db/knex.js";
import { createPayment } from "../models/PaymentModel.js";

export async function createEvent(req, res) {
  const userId = req.user?.userId;

  try {
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const {
      title,
      description,
      startsAt,
      endsAt,
      location,
      price,
      card,
    } = req.body || {};

    if (!title || !startsAt || !endsAt) {
      return res.status(400).json({
        error: "title, startsAt, and endsAt are required",
      });
    }

    if (!card || typeof card !== "object") {
      return res.status(400).json({
        error: "card field is required and must be an object",
      });
    }

    const {
      holderName,
      number,
      expMonth,
      expYear,
      cvc,
    } = card;

    if (!holderName || !number || !expMonth || !expYear || !cvc) {
      return res.status(400).json({
        error:
          "card.holderName, card.number, card.expMonth, card.expYear, and card.cvc are required",
      });
    }

    const starts = new Date(startsAt);
    const ends = new Date(endsAt);
    if (Number.isNaN(starts.getTime()) || Number.isNaN(ends.getTime())) {
      return res.status(400).json({ error: "Invalid startsAt or endsAt" });
    }
    if (ends < starts) {
      return res.status(400).json({ error: "endsAt must be >= startsAt" });
    }

    const numericPrice =
      price === undefined || price === null || price === ""
        ? 0
        : Number(price);

    if (Number.isNaN(numericPrice) || numericPrice < 0) {
      return res
        .status(400)
        .json({ error: "price must be a non-negative number" });
    }

    const organizer = await db("organizers").where({ userId }).first();
    if (!organizer) {
      return res
        .status(404)
        .json({ error: "Organizer profile not found for this user" });
    }

    const normalizedNumber = String(number).replace(/\s+/g, "");
    const last4 = normalizedNumber.slice(-4);
    let brand = "card";
    if (/^4\d{3}/.test(normalizedNumber)) brand = "visa";
    else if (/^5[1-5]\d{2}/.test(normalizedNumber)) brand = "mastercard";
    else if (/^3[47]\d{2}/.test(normalizedNumber)) brand = "amex";

    const providerRef = `test_${Date.now()}_${Math.floor(Math.random() * 9999)}`;

    const result = await db.transaction(async (trx) => {
      const [event] = await trx("events")
        .insert({
          organizerId: organizer.organizerId,
          title,
          description,
          startsAt: starts.toISOString(),
          endsAt: ends.toISOString(),
          location,
          price: numericPrice,
        })
        .returning("*");

      const [payment] = await trx("payments")
        .insert({
          userId,
          eventId: event.eventId,
          amount: numericPrice,
          currency: "CAD",
          status: "succeeded",
          provider: "test-gateway",
          providerRef,
          cardBrand: brand,
          cardLast4: last4,
        })
        .returning("*");

      return { event, payment };
    });

    return res.status(201).json({
      message: "Event created and payment recorded (stub)",
      event: result.event,
      payment: result.payment,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Failed to create event" });
  }
}
