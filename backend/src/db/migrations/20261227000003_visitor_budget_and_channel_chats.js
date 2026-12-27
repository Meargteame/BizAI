exports.up = async function up(knex) {
  // What each visitor has cost a business today. Older days are deleted.
  await knex.schema.createTable('ai_visitor_usage', (t) => {
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.date('day').notNullable();
    t.string('visitor_key', 64).notNullable(); // keyed hash, never an address or ID
    t.decimal('cost_usd', 12, 6).notNullable().defaultTo(0);
    t.primary(['business_id', 'day', 'visitor_key']);
  });

  // The chat on the platform a conversation belongs to, e.g. a Telegram chat ID
  await knex.schema.alterTable('conversations', (t) => {
    t.string('external_chat_id', 255);
    t.index(['business_id', 'channel', 'external_chat_id']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.alterTable('conversations', (t) => t.dropColumn('external_chat_id'));
  await knex.schema.dropTable('ai_visitor_usage');
};
