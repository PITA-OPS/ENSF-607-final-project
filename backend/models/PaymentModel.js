// backend/models/PaymentModel.js
import db from "../db/knex.js";

export async function createPayment(payment) {
  const [row] = await db("payments").insert(payment).returning("*");
  return row;
}

export async function getPaymentsForUser({ userId, limit = 20, offset = 0, status }) {
  const [row] = await db("payments")
    .where({ userId })
    .modify((qb) => {
      if (status) qb.andWhere({ status });
    })
    .count("* as total");

  const total = Number(row?.total ?? 0);

  const items = await db("payments")
    .where({ userId })
    .modify((qb) => {
      if (status) qb.andWhere({ status });
    })
    .orderBy("created_at", "desc")
    .limit(limit)
    .offset(offset);

  return { total, items };
}
