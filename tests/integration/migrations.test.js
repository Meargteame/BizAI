import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Versioned migrations', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { db } = app;
  const owner = await app.createOwner('owner');
  await db('customers').insert({ business_id: owner.business.id, name: 'Sara' });
  const recorded = async () => (await db('knex_migrations').orderBy('id')).map((m) => m.name);
  const all = await recorded();

  /** Put the database back to how the old single script left it. */
  const unversion = async () => {
    const versioned = all.slice(1).reverse(); // everything after the baseline
    for (const name of versioned) await (await import(`#server/db/migrations/${name}`)).down(db);
    await db.schema.dropTable('knex_migrations').dropTable('knex_migrations_lock');
  };

  await t.test('running again does nothing', async () => {
    assert.ok(all.length >= 2);
    assert.match(app.migrateAgain(), /Nothing to do/);
    assert.deepStrictEqual(await recorded(), all);
    const { status } = await import('#server/db/migrate.js');
    assert.deepStrictEqual(await status(), { completed: all, pending: [] });
  });

  await t.test('a database from before versioning is adopted with its data', async () => {
    await unversion();
    const before = [await db('businesses'), await db('customers')];

    const { status } = await import('#server/db/migrate.js');
    assert.deepStrictEqual(await status(), { completed: [], pending: all });
    assert.strictEqual(await db.schema.hasTable('knex_migrations'), false, 'checking the status changes nothing');

    app.migrateAgain();
    assert.deepStrictEqual(await recorded(), all);
    // Newer columns come back empty. Everything else must be the same.
    const after = [await db('businesses').select(Object.keys(before[0][0])), await db('customers')];
    assert.deepStrictEqual(after, before);
    assert.ok(await db.schema.hasTable('channel_identities'));
    assert.ok(await db.schema.hasColumn('conversations', 'external_chat_id'));
  });

  await t.test('existing bad links are reported and kept, not fatal', async () => {
    const other = await app.createOwner('other');
    const customer = await db('customers').first();
    await unversion();
    const { rows } = await db.raw(`select conname from pg_constraint where conrelid = 'leads'::regclass and contype = 'f' and array_length(conkey, 1) = 2`);
    for (const { conname } of rows) await db.raw('alter table leads drop constraint ??', [conname]);
    await db('leads').insert({ business_id: other.business.id, customer_id: customer.id, name: 'bad link' });

    assert.match(app.migrateAgain(), /leads_customer_id\w*: existing rows link across businesses/);
    assert.deepStrictEqual(await recorded(), all);
    assert.strictEqual((await db('leads').where({ name: 'bad link' })).length, 1);
    await assert.rejects(db('leads').insert({ business_id: other.business.id, customer_id: customer.id, name: 'new' }), { code: '23503' });
  });

  await t.test('the baseline refuses to roll back', async () => {
    const baseline = await import('#server/db/migrations/20261227000001_baseline.js');
    await assert.rejects(baseline.down(), /delete all data/);
  });
});
