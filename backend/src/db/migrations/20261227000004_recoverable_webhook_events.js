exports.up = async function up(knex) {
  // Empty while a message is being handled. If the server dies then, the
  // platform's retry can take the event over instead of being ignored.
  await knex.schema.alterTable('webhook_events', (t) => t.timestamp('completed_at'));
  await knex('webhook_events').update({ completed_at: knex.ref('created_at') });

  // The platform's ID for the event a message came from or answers
  await knex.schema.alterTable('messages', (t) => t.string('external_id', 255));
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('messages', (t) => t.dropColumn('external_id'));
  await knex.schema.alterTable('webhook_events', (t) => t.dropColumn('completed_at'));
};
