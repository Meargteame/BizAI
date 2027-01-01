export async function up(knex) {
  await knex.schema.alterTable('businesses', (t) => t.date('reminded_on')); // the day of the latest reminder
}

export async function down(knex) {
  await knex.schema.alterTable('businesses', (t) => t.dropColumn('reminded_on'));
}
