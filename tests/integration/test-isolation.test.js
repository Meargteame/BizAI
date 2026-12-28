import test from 'node:test';
import assert from 'node:assert';

test('the test helper refuses to run against a database that is not its own', async () => {
  // What a test does wrong when it requires app code at the top of the file.
  // This address is never contacted: the pool only connects when it is used.
  const original = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://nobody:x@127.0.0.1:1/not_the_test_database';
  const { default: db } = await import('#server/db/connection.js');
  if (original) process.env.DATABASE_URL = original;
  else delete process.env.DATABASE_URL; // the helper reads it from .env

  const { startTestApp } = await import('../helpers/testApp.js');
  await assert.rejects(startTestApp(), /loaded before startTestApp/);
  await db.destroy();
});
