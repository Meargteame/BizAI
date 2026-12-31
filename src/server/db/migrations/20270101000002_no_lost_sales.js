export async function up(knex) {
  await knex.schema.alterTable('messages', (t) => {
    t.string('about', 500); // what the customer replied to, or the product they came from
    t.jsonb('attachment'); // a file that stays with Telegram: { kind, file_id, bot_id, name, mime }
  });
  await knex.schema.alterTable('businesses', (t) => {
    t.text('delivery_info');
    t.text('payment_info');
  });
  // The description as a post or list gave it. As long as the owner has not changed it, a newer post may.
  await knex.schema.alterTable('products', (t) => t.text('imported_description'));

  // Which customer a message to the owner is about, so that the owner can answer by replying to it
  await knex.schema.createTable('owner_alerts', (t) => {
    t.string('bot_id', 50).notNullable();
    t.string('chat_id', 50).notNullable();
    t.bigInteger('message_id').notNullable();
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.uuid('conversation_id').notNullable().references('id').inTable('conversations').onDelete('CASCADE').index();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.primary(['bot_id', 'chat_id', 'message_id']);
    t.index(['business_id', 'created_at']);
  });

  // The product someone came from. Nothing else is saved about a person who has not written yet.
  await knex.schema.createTable('telegram_visits', (t) => {
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.string('user_id', 50).notNullable();
    t.uuid('product_id').notNullable().references('id').inTable('products').onDelete('CASCADE').index();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.primary(['business_id', 'user_id']);
  });
}

export async function down(knex) {
  await knex.schema.dropTable('telegram_visits');
  await knex.schema.dropTable('owner_alerts');
  await knex.schema.alterTable('products', (t) => t.dropColumn('imported_description'));
  await knex.schema.alterTable('businesses', (t) => t.dropColumns('delivery_info', 'payment_info'));
  await knex.schema.alterTable('messages', (t) => t.dropColumns('about', 'attachment'));
}
