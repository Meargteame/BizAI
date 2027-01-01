/** What delivery costs by area: [{ name, price }], and the area of an order. */
export async function up(knex) {
  await knex.schema.alterTable('businesses', (t) => t.jsonb('delivery_areas').notNullable().defaultTo('[]'));
  await knex.schema.alterTable('orders', (t) => t.string('delivery_area', 100));
}

export async function down(knex) {
  await knex.schema.alterTable('orders', (t) => t.dropColumn('delivery_area'));
  await knex.schema.alterTable('businesses', (t) => t.dropColumn('delivery_areas'));
}
