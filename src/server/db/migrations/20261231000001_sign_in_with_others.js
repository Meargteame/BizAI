export async function up(knex) {
  // A person's Google or Telegram account, as another way to sign in
  await knex.schema.createTable('user_identities', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    t.string('provider', 20).notNullable();
    t.string('subject', 255).notNullable(); // the provider's own ID; names and emails can change
    t.string('label', 255); // shown to the person, such as an email or @username
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.unique(['provider', 'subject']);
    t.unique(['user_id', 'provider']);
  });
  // Telegram gives no email, and neither provider gives a password
  await knex.raw('alter table users alter column email drop not null, alter column password_hash drop not null');
}

/** Refuses when someone without an email or password has signed up since. */
export async function down(knex) {
  await knex.raw('alter table users alter column email set not null, alter column password_hash set not null');
  await knex.schema.dropTable('user_identities');
}
