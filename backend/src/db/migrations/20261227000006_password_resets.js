exports.up = async function up(knex) {
  await knex.schema.createTable('password_resets', (t) => {
    t.string('token_hash', 64).primary(); // SHA-256; the token itself is only in the email
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE').index();
    t.timestamp('expires_at').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  // Sessions that started before this moment are no longer valid
  await knex.schema.alterTable('users', (t) => t.timestamp('sessions_valid_from'));
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('users', (t) => t.dropColumn('sessions_valid_from'));
  await knex.schema.dropTable('password_resets');
};
