/** The look of the shop window: an id from src/lib/shopTemplates.js. */
export async function up(knex) {
  await knex.schema.alterTable('businesses', (t) => t.string('shop_template', 30).notNullable().defaultTo('pop'));
}

export async function down(knex) {
  await knex.schema.alterTable('businesses', (t) => t.dropColumn('shop_template'));
}
