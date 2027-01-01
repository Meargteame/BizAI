/** What the shop says about returns and refunds, shown before a customer orders. */
export async function up(knex) {
  await knex.schema.alterTable('businesses', (t) => t.text('return_info'));
}

export async function down(knex) {
  await knex.schema.alterTable('businesses', (t) => t.dropColumn('return_info'));
}
