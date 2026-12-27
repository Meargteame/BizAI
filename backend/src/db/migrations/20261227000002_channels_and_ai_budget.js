exports.up = async function up(knex) {
  // Which business owns a channel account, e.g. a WhatsApp phone_number_id
  await knex.schema.createTable('channel_connections', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.string('channel', 50).notNullable();
    t.string('external_id', 255).notNullable();
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.unique(['channel', 'external_id']);
    t.index('business_id');
  });

  // Which customer a person on a channel is, by the platform's own ID
  await knex.schema.createTable('channel_identities', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable();
    t.uuid('customer_id').notNullable();
    t.string('channel', 50).notNullable();
    t.string('external_id', 255).notNullable();
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.unique(['business_id', 'channel', 'external_id']);
    t.foreign(['business_id', 'customer_id']).references(['business_id', 'id']).inTable('customers').onDelete('CASCADE');
    t.index('customer_id');
  });

  await knex.schema.createTable('ai_daily_usage', (t) => {
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
    t.date('day').notNullable();
    t.decimal('cost_usd', 12, 6).notNullable().defaultTo(0);
    t.primary(['business_id', 'day']);
  });
};

exports.down = async function down(knex) {
  await knex.schema.dropTable('ai_daily_usage');
  await knex.schema.dropTable('channel_identities');
  await knex.schema.dropTable('channel_connections');
};
