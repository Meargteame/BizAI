export async function up(knex) {
  // Pictures are small JPEGs, so they need no file storage of their own.
  await knex.schema.createTable('product_images', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()')); // a new picture gets a new address
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.uuid('product_id').notNullable().unique().references('id').inTable('products').onDelete('CASCADE');
    t.binary('data').notNullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  // The picture that was sent with a message
  await knex.schema.alterTable('messages', (t) => t.string('image_url', 500));

  // Channels whose new posts update a shop's products
  await knex.schema.createTable('telegram_channels', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.string('bot_id', 50).notNullable();
    t.string('chat_id', 50).notNullable();
    t.string('title', 255).notNullable();
    t.string('username', 255);
    t.string('added_by', 50).notNullable(); // Telegram's number of the person
    t.string('added_by_name', 255);
    t.timestamp('approved_at'); // empty: added by someone the shop does not know
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['bot_id', 'chat_id']);
  });
  // What was read from each post, so that an edited post only changes what was edited
  await knex.schema.createTable('telegram_channel_posts', (t) => {
    t.uuid('channel_id').notNullable().references('id').inTable('telegram_channels').onDelete('CASCADE');
    t.bigInteger('message_id').notNullable();
    t.jsonb('found').notNullable();
    t.primary(['channel_id', 'message_id']);
  });
}

export async function down(knex) {
  await knex.schema.dropTable('telegram_channel_posts');
  await knex.schema.dropTable('telegram_channels');
  await knex.schema.alterTable('messages', (t) => t.dropColumn('image_url'));
  await knex.schema.dropTable('product_images');
  await knex('products').where('image_url', 'like', '/api/public/images/%').update({ image_url: null });
}
