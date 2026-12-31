export async function up(knex) {
  // How often someone did something in the current time window. In the
  // database, because a host can run several copies of the app at once.
  await knex.schema.createTable('rate_limits', (t) => {
    t.string('name', 64).notNullable();
    t.string('key', 64).notNullable(); // a keyed hash: addresses and emails are not stored
    t.integer('count').notNullable();
    t.timestamp('reset_at').notNullable().index();
    t.primary(['name', 'key']);
  });
}

export async function down(knex) {
  await knex.schema.dropTable('rate_limits');
}
