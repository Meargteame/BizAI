export async function up(knex) {
  // Sizes, colours and other versions of a product, each of which can be sold out
  await knex.schema.createTable('product_options', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.uuid('product_id').notNullable().references('id').inTable('products').onDelete('CASCADE').index();
    t.string('name', 100).notNullable();
    t.decimal('price', 12, 2); // empty: the product's price
    t.boolean('is_available').notNullable().defaultTo(true);
    t.integer('sort_order').notNullable().defaultTo(0);
  });

  await knex.schema.createTable('orders', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.integer('number').notNullable(); // counts from 1 in each shop
    t.uuid('customer_id').references('id').inTable('customers').onDelete('SET NULL').index();
    t.uuid('conversation_id').references('id').inTable('conversations').onDelete('SET NULL').index();
    t.string('channel', 50).notNullable();
    t.string('status', 20).notNullable().defaultTo('new'); // new, confirmed, on_the_way, delivered, cancelled
    t.string('customer_name', 255);
    t.string('phone', 50);
    t.string('address', 500);
    t.string('note', 1000);
    t.decimal('delivery_fee', 12, 2).notNullable().defaultTo(0);
    t.decimal('total', 14, 2); // empty while a price is not known
    t.string('currency', 10).notNullable();
    t.uuid('receipt_message_id').references('id').inTable('messages').onDelete('SET NULL').index();
    t.timestamp('confirmed_at');
    t.timestamp('paid_at');
    t.timestamps(true, true);
    t.unique(['business_id', 'number']);
    t.index(['business_id', 'created_at']);
  });
  await knex.raw(`alter table orders add constraint orders_status_known check (status in ('new', 'confirmed', 'on_the_way', 'delivered', 'cancelled'))`);

  // Names and prices as they were when the customer ordered
  await knex.schema.createTable('order_items', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('order_id').notNullable().references('id').inTable('orders').onDelete('CASCADE').index();
    t.uuid('product_id').references('id').inTable('products').onDelete('SET NULL').index();
    t.uuid('option_id').references('id').inTable('product_options').onDelete('SET NULL').index();
    t.string('name', 255).notNullable();
    t.string('option', 100);
    t.decimal('price', 12, 2);
    t.integer('quantity').notNullable();
    t.integer('sort_order').notNullable().defaultTo(0);
  });

  await knex.schema.alterTable('businesses', (t) => t.boolean('takes_orders').notNullable().defaultTo(true));
}

export async function down(knex) {
  await knex.schema.alterTable('businesses', (t) => t.dropColumn('takes_orders'));
  await knex.schema.dropTable('order_items');
  await knex.schema.dropTable('orders');
  await knex.schema.dropTable('product_options');
}
