/** Several pictures for a product. The first one is also in products.image_url, where most pages look. */
export async function up(knex) {
  await knex.schema.alterTable('product_images', (t) => {
    t.dropUnique(['product_id']);
    t.integer('sort_order').notNullable().defaultTo(0);
    t.index('product_id');
  });
  // Telegram sends every photo of a channel post on its own, in any order, and the text with only one of them.
  await knex.schema.createTable('telegram_album_photos', (t) => {
    t.uuid('channel_id').notNullable().references('id').inTable('telegram_channels').onDelete('CASCADE');
    t.bigInteger('message_id').notNullable();
    t.string('album_id', 50).notNullable();
    t.string('file_id', 255).notNullable();
    t.uuid('product_id').references('id').inTable('products').onDelete('CASCADE').index(); // only at the photo with the text
    t.timestamp('added_at'); // empty: waits for the text
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.primary(['channel_id', 'message_id']);
    t.index(['channel_id', 'album_id']);
  });
}

export async function down(knex) {
  await knex.schema.dropTable('telegram_album_photos');
  // Only the first picture of each product stays
  await knex.raw(`delete from product_images i using products p where p.id = i.product_id and p.image_url is distinct from '/api/public/images/' || i.id`);
  await knex.schema.alterTable('product_images', (t) => {
    t.dropIndex('product_id');
    t.dropColumn('sort_order');
    t.unique(['product_id']);
  });
}
