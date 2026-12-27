/**
 * Baseline schema. Databases created before versioned migrations already have
 * some or all of this, so every step checks first and skips what exists.
 * Later migrations do not need such checks.
 */

/**
 * Make cross-business links impossible in the database itself, whatever the
 * application does. Additive only: no rows are changed or removed.
 * Needs PostgreSQL 15+ for `ON DELETE SET NULL (column)`.
 */
async function addTenantConstraints(db) {
  const exists = async (name) => {
    const { rows } = await db.raw('select 1 from pg_constraint where conname = ?', [name]);
    return rows.length > 0;
  };

  for (const table of ['customers', 'leads', 'knowledge_documents']) {
    const name = `${table}_business_id_id_unique`;
    if (!(await exists(name))) {
      await db.raw('alter table ?? add constraint ?? unique (business_id, id)', [table, name]);
    }
  }

  const links = [
    ['conversations', 'customer_id', 'customers', 'set null (customer_id)'],
    ['conversations', 'lead_id', 'leads', 'set null (lead_id)'],
    ['leads', 'customer_id', 'customers', 'set null (customer_id)'],
    ['appointments', 'customer_id', 'customers', 'set null (customer_id)'],
    ['knowledge_chunks', 'document_id', 'knowledge_documents', 'cascade'],
  ];
  for (const [table, column, target, onDelete] of links) {
    const name = `${table}_${column}_same_business`;
    if (await exists(name)) continue;
    // NOT VALID protects new writes at once without failing on old rows.
    await db.raw(
      `alter table ?? add constraint ?? foreign key (business_id, ??) references ?? (business_id, id) on delete ${onDelete} not valid`,
      [table, name, column, target]
    );
    try {
      // A nested transaction, so a failed check does not undo the migration.
      await db.transaction((trx) => trx.raw('alter table ?? validate constraint ??', [table, name]));
      console.log(`  ✅ ${name}`);
    } catch (err) {
      console.warn(`  ⚠️  ${name}: existing rows link across businesses and need review (${err.code})`);
    }
  }
}

exports.up = async function up(db) {
  // ── Users ──────────────────────────────────────
  if (!(await db.schema.hasTable('users'))) {
    await db.schema.createTable('users', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.string('name', 255).notNullable();
      t.string('email', 255).notNullable().unique();
      t.string('password_hash', 255).notNullable();
      t.timestamps(true, true); // created_at, updated_at
    });
    console.log('  ✅ users');
  }

  // ── Businesses ─────────────────────────────────
  if (!(await db.schema.hasTable('businesses'))) {
    await db.schema.createTable('businesses', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.string('name', 255).notNullable();
      t.string('slug', 255).notNullable().unique();
      t.string('business_type', 100);
      t.text('description');
      t.string('location', 500);
      t.string('phone', 50);
      t.string('email', 255);
      t.string('website', 500);
      t.jsonb('opening_hours');
      t.string('currency', 10).defaultTo('ETB');
      t.boolean('onboarding_completed').defaultTo(false);
      // AI settings
      t.string('ai_tone', 50).defaultTo('professional');
      t.string('ai_language_preference', 20).defaultTo('auto');
      t.boolean('ai_can_capture_leads').defaultTo(true);
      t.boolean('ai_can_create_appointments').defaultTo(false);
      t.timestamps(true, true);
    });
    console.log('  ✅ businesses');
  }

  // ── Business Members ───────────────────────────
  if (!(await db.schema.hasTable('business_members'))) {
    await db.schema.createTable('business_members', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.string('role', 50).defaultTo('owner');
      t.timestamp('created_at').defaultTo(db.fn.now());
      t.unique(['business_id', 'user_id']);
    });
    console.log('  ✅ business_members');
  }

  // ── Products ───────────────────────────────────
  if (!(await db.schema.hasTable('products'))) {
    await db.schema.createTable('products', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.string('name', 255).notNullable();
      t.text('description');
      t.string('category', 100);
      t.decimal('price', 12, 2);
      t.string('currency', 10).defaultTo('ETB');
      t.boolean('is_available').defaultTo(true);
      t.string('image_url', 500);
      t.text('notes');
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ products');
  }

  // ── FAQs ───────────────────────────────────────
  if (!(await db.schema.hasTable('faqs'))) {
    await db.schema.createTable('faqs', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.text('question').notNullable();
      t.text('answer').notNullable();
      t.integer('sort_order').defaultTo(0);
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ faqs');
  }

  // ── Business Policies ─────────────────────────
  if (!(await db.schema.hasTable('business_policies'))) {
    await db.schema.createTable('business_policies', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.string('title', 255).notNullable();
      t.text('content').notNullable();
      t.string('policy_type', 100); // refund, cancellation, delivery, payment, booking
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ business_policies');
  }

  // ── Knowledge Documents ────────────────────────
  if (!(await db.schema.hasTable('knowledge_documents'))) {
    await db.schema.createTable('knowledge_documents', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.string('title', 255).notNullable();
      t.text('content');
      t.string('document_type', 50); // text, faq, product, document
      t.string('file_path', 500);
      t.string('file_type', 20);
      t.integer('file_size');
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ knowledge_documents');
  }

  // ── Knowledge Chunks ───────────────────────────
  if (!(await db.schema.hasTable('knowledge_chunks'))) {
    await db.schema.createTable('knowledge_chunks', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('document_id').notNullable().references('id').inTable('knowledge_documents').onDelete('CASCADE');
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.text('content').notNullable();
      t.integer('chunk_index').defaultTo(0);
      t.jsonb('embedding'); // JSON array for now; pgvector later
      t.timestamp('created_at').defaultTo(db.fn.now());
      t.index('business_id');
      t.index('document_id');
    });
    console.log('  ✅ knowledge_chunks');
  }

  // ── Customers ──────────────────────────────────
  if (!(await db.schema.hasTable('customers'))) {
    await db.schema.createTable('customers', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.string('name', 255);
      t.string('phone', 50);
      t.string('email', 255);
      t.text('notes');
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ customers');
  }

  // ── Leads ──────────────────────────────────────
  if (!(await db.schema.hasTable('leads'))) {
    await db.schema.createTable('leads', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.uuid('customer_id').nullable().references('id').inTable('customers').onDelete('SET NULL');
      t.string('name', 255);
      t.string('phone', 50);
      t.string('email', 255);
      t.string('source', 100).defaultTo('ai_chat');
      t.string('interest', 500);
      t.string('status', 50).defaultTo('new'); // new, contacted, qualified, booked, won, lost
      t.text('notes');
      t.timestamps(true, true);
      t.index('business_id');
      t.index('status');
    });
    console.log('  ✅ leads');
  }

  // ── Conversations ──────────────────────────────
  if (!(await db.schema.hasTable('conversations'))) {
    await db.schema.createTable('conversations', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.uuid('customer_id').nullable().references('id').inTable('customers').onDelete('SET NULL');
      t.uuid('lead_id').nullable().references('id').inTable('leads').onDelete('SET NULL');
      t.string('title', 255);
      t.string('status', 50).defaultTo('active'); // active, closed
      t.string('channel', 50).defaultTo('web'); // web, whatsapp, telegram
      t.boolean('is_public').defaultTo(false);
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ conversations');
  }

  // ── Messages ───────────────────────────────────
  if (!(await db.schema.hasTable('messages'))) {
    await db.schema.createTable('messages', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('conversation_id').notNullable().references('id').inTable('conversations').onDelete('CASCADE');
      t.string('role', 20).notNullable(); // user, assistant, system
      t.text('content').notNullable();
      t.timestamp('created_at').defaultTo(db.fn.now());
      t.index('conversation_id');
    });
    console.log('  ✅ messages');
  }

  // ── Appointments ───────────────────────────────
  if (!(await db.schema.hasTable('appointments'))) {
    await db.schema.createTable('appointments', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.uuid('customer_id').nullable().references('id').inTable('customers').onDelete('SET NULL');
      t.string('service', 255);
      t.date('date').notNullable();
      t.time('start_time');
      t.time('end_time');
      t.string('status', 50).defaultTo('pending'); // pending, confirmed, completed, cancelled
      t.text('notes');
      t.string('customer_name', 255);
      t.string('customer_phone', 50);
      t.timestamps(true, true);
      t.index('business_id');
    });
    console.log('  ✅ appointments');
  }

  // ── AI Generations (cost tracking) ─────────────
  if (!(await db.schema.hasTable('ai_generations'))) {
    await db.schema.createTable('ai_generations', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
      t.string('model', 100);
      t.string('request_type', 100); // chat, follow_up, promotion, summarize
      t.integer('input_tokens');
      t.integer('output_tokens');
      t.decimal('estimated_cost', 10, 6);
      t.timestamp('created_at').defaultTo(db.fn.now());
      t.index('business_id');
    });
    console.log('  ✅ ai_generations');
  }

  // ── Analytics Events ───────────────────────────
  if (!(await db.schema.hasTable('analytics_events'))) {
    await db.schema.createTable('analytics_events', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.string('event_type', 100).notNullable();
      t.jsonb('event_data');
      t.timestamp('created_at').defaultTo(db.fn.now());
      t.index('business_id');
      t.index('event_type');
    });
    console.log('  ✅ analytics_events');
  }

  // ── Webhook events (replay protection) ─────────
  if (!(await db.schema.hasTable('webhook_events'))) {
    await db.schema.createTable('webhook_events', (t) => {
      t.uuid('id').primary().defaultTo(db.raw('gen_random_uuid()'));
      t.uuid('business_id').notNullable().references('id').inTable('businesses').onDelete('CASCADE');
      t.string('channel', 50).notNullable();
      t.string('scope', 64).notNullable();
      t.string('event_id', 255).notNullable();
      t.timestamp('created_at').defaultTo(db.fn.now());
      t.unique(['channel', 'scope', 'event_id']);
      t.index('business_id');
    });
    console.log('  ✅ webhook_events');
  }

  await addTenantConstraints(db);
};

exports.down = async function down() {
  throw new Error('The baseline cannot be rolled back: that would delete all data');
};
