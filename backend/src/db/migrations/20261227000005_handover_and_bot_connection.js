exports.up = async function up(knex) {
  // While this is in the future, a person is handling the conversation
  await knex.schema.alterTable('conversations', (t) => t.timestamp('ai_paused_until'));

  // "unconfirmed" when the platform never said whether a message arrived
  await knex.schema.alterTable('messages', (t) => t.string('delivery', 20));

  await knex.schema.alterTable('channel_connections', (t) => {
    t.text('credentials'); // encrypted, see lib/secrets.js
    t.string('display_name', 255);
  });
  await knex.raw(`create unique index channel_connections_one_telegram_bot
    on channel_connections (business_id) where channel = 'telegram'`);
};

exports.down = async function down(knex) {
  await knex.raw('drop index channel_connections_one_telegram_bot');
  await knex.schema.alterTable('channel_connections', (t) => t.dropColumns('credentials', 'display_name'));
  await knex.schema.alterTable('messages', (t) => t.dropColumn('delivery'));
  await knex.schema.alterTable('conversations', (t) => t.dropColumn('ai_paused_until'));
};
