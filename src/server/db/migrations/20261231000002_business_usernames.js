export async function up(knex) {
  // Names a business had before (businesses.slug is the current one). They keep
  // leading to it, and nobody else can take them and receive its customers.
  await knex.schema.createTable('old_usernames', (t) => {
    t.string('username', 255).primary();
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  await knex.schema.dropTable('old_usernames');
}
