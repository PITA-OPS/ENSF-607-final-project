// backend/migrations/20251118_create_payments.js

export async function up(knex) {
  await knex.schema.createTable("payments", (table) => {
    table.increments("paymentId").primary();
    table
      .integer("userId")
      .unsigned()
      .notNullable()
      .references("userId")
      .inTable("users")
      .onDelete("CASCADE");

    table
      .integer("eventId")
      .unsigned()
      .notNullable()
      .references("eventId")
      .inTable("events")
      .onDelete("CASCADE");

    table.decimal("amount", 10, 2).notNullable();
    table.string("currency", 8).notNullable().defaultTo("CAD");

    table.string("status").notNullable().defaultTo("succeeded");
    table.string("provider").notNullable().defaultTo("test-gateway");
    table.string("providerRef").nullable();

    table.string("cardBrand").nullable();
    table.string("cardLast4", 4).nullable();

    table.timestamps(true, true);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists("payments");
}
