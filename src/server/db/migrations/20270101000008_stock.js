/** How many are left. Empty: the shop does not count them. */
export async function up(knex) {
  for (const table of ['products', 'product_options']) await knex.schema.alterTable(table, (t) => t.integer('stock'));
  await knex.schema.alterTable('order_items', (t) => t.integer('taken').notNullable().defaultTo(0)); // taken from the stock when it was confirmed
}

export async function down(knex) {
  await knex.schema.alterTable('order_items', (t) => t.dropColumn('taken'));
  for (const table of ['products', 'product_options']) await knex.schema.alterTable(table, (t) => t.dropColumn('stock'));
}
