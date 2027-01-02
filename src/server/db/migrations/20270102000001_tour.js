/** When someone finished or skipped the first-time tour, so that it shows only once. */
export async function up(knex) {
  await knex.schema.alterTable('users', (t) => t.timestamp('tour_seen_at'));
}

export async function down(knex) {
  await knex.schema.alterTable('users', (t) => t.dropColumn('tour_seen_at'));
}
