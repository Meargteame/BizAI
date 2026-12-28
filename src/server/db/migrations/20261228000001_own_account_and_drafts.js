export async function up(knex) {
  // People whose own Telegram account is connected to a shop's bot. Nothing
  // from an account is read or stored until the owner has approved it.
  await knex.schema.createTable('telegram_accounts', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.string('bot_id', 50).notNullable();
    t.string('user_id', 50).notNullable();
    t.string('connection_id', 255).notNullable();
    t.string('user_chat_id', 50);
    t.string('name', 255);
    t.string('username', 255);
    t.boolean('can_reply').notNullable().defaultTo(false);
    t.boolean('is_enabled').notNullable().defaultTo(false);
    t.timestamp('approved_at');
    t.timestamps(true, true);
    t.unique(['business_id', 'user_id']);
    t.unique(['business_id', 'id']); // lets conversations point here within one business
    t.index(['business_id', 'connection_id']);
  });

  await knex.schema.alterTable('conversations', (t) => {
    t.uuid('telegram_account_id');
    // An answer the AI wrote for the message `ai_draft_for`, waiting for the owner
    t.text('ai_draft');
    t.uuid('ai_draft_for');
    t.specificType('ai_draft_warnings', 'text[]');
    t.timestamp('owner_alerted_at');
    // The AI passed the customer on to a person, who has not answered yet
    t.timestamp('handoff_at');
    t.string('handoff_reason', 500);
  });
  await knex.raw(`alter table conversations add constraint conversations_telegram_account_same_business
    foreign key (business_id, telegram_account_id) references telegram_accounts (business_id, id) on delete set null (telegram_account_id)`);

  await knex.schema.alterTable('businesses', (t) => {
    // Channels where the owner sends every answer. In a person's own account it starts that way.
    t.specificType('ai_draft_channels', 'text[]').notNullable().defaultTo(knex.raw(`'{telegram_business}'`));
    // The owner's private chat with the shop's bot, for alerts
    t.string('owner_chat_id', 50);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('businesses', (t) => t.dropColumns('ai_draft_channels', 'owner_chat_id'));
  await knex.schema.alterTable('conversations', (t) => {
    t.dropForeign(['business_id', 'telegram_account_id'], 'conversations_telegram_account_same_business');
    t.dropColumns('telegram_account_id', 'ai_draft', 'ai_draft_for', 'ai_draft_warnings', 'owner_alerted_at', 'handoff_at', 'handoff_reason');
  });
  await knex.schema.dropTable('telegram_accounts');
}
