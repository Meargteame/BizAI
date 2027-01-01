export async function up(knex) {
  await knex.schema.alterTable('businesses', (t) => {
    t.boolean('ai_enabled').notNullable().defaultTo(true); // the owner's own switch
    t.boolean('weekly_report').notNullable().defaultTo(true);
    t.date('reported_on'); // the Monday of the latest weekly report
    // Only the people who run the platform change these
    t.timestamp('paused_at');
    t.string('pause_reason', 500);
    t.timestamp('trial_ends_at'); // empty: has not begun
    t.timestamp('paid_until');
    t.decimal('ai_daily_limit_usd', 8, 2); // empty: AI_DAILY_BUDGET_USD
  });

  // Photos that a shop sends to its customers
  await knex.schema.createTable('message_images', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.uuid('message_id').notNullable().references('id').inTable('messages').onDelete('CASCADE').index();
    t.binary('data').notNullable();
  });

  await knex.schema.createTable('feedback', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.uuid('user_id').references('id').inTable('users').onDelete('SET NULL').index();
    t.text('text').notNullable();
    t.timestamp('done_at');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });

  // What a seller says they have paid, until someone has checked it
  await knex.schema.createTable('payments', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.integer('months').notNullable();
    t.decimal('amount', 12, 2).notNullable(); // Birr
    t.string('reference', 200).notNullable();
    t.string('status', 20).notNullable().defaultTo('waiting'); // waiting, confirmed, refused
    t.timestamp('decided_at');
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(`alter table payments add constraint payments_status_known check (status in ('waiting', 'confirmed', 'refused'))`);
  await knex.raw(`create unique index payments_one_waiting on payments (business_id) where status = 'waiting'`);

  await knex.schema.createTable('team_invites', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE').index();
    t.string('code_hash', 64).notNullable().unique();
    t.timestamp('expires_at').notNullable();
  });

  await knex.schema.alterTable('appointments', (t) => {
    t.uuid('conversation_id').references('id').inTable('conversations').onDelete('SET NULL').index();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('appointments', (t) => t.dropColumn('conversation_id'));
  for (const table of ['team_invites', 'payments', 'feedback', 'message_images']) await knex.schema.dropTable(table);
  await knex.schema.alterTable('businesses', (t) => t.dropColumns(
    'ai_enabled', 'weekly_report', 'reported_on', 'paused_at', 'pause_reason', 'trial_ends_at', 'paid_until', 'ai_daily_limit_usd',
  ));
}
