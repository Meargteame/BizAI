/** The bank's transaction number of a payment, so that the same one is not accepted twice. */
export async function up(knex) {
  await knex.schema.alterTable('orders', (t) => t.string('payment_ref', 60));
}

export async function down(knex) {
  await knex.schema.alterTable('orders', (t) => t.dropColumn('payment_ref'));
}
