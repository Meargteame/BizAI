export async function up(knex) {
  // One bot of the platform serves every shop, so the bot's ID no longer says
  // which shop an account belongs to. One account can only belong to one shop.
  await knex.schema.alterTable('telegram_accounts', (t) => {
    t.string('connection_id', 255).nullable().alter(); // empty until the person has added the bot in Telegram
    t.unique(['bot_id', 'user_id']);
    t.index(['bot_id', 'connection_id']);
  });
  // Someone who is making a bot for a shop. Telegram only says who made a bot, not what for.
  await knex.schema.createTable('telegram_bot_requests', (t) => {
    t.string('user_id', 50).primary();
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  // The bot that writes to owner_chat_id. Empty means the shop's own bot.
  await knex.schema.alterTable('businesses', (t) => t.string('owner_bot_id', 50));
}

export async function down(knex) {
  await knex.schema.dropTable('telegram_bot_requests');
  await knex.schema.alterTable('businesses', (t) => t.dropColumn('owner_bot_id'));
  await knex('telegram_accounts').whereNull('connection_id').del();
  await knex.schema.alterTable('telegram_accounts', (t) => {
    t.dropIndex(['bot_id', 'connection_id']);
    t.dropUnique(['bot_id', 'user_id']);
    t.string('connection_id', 255).notNullable().alter();
  });
}
