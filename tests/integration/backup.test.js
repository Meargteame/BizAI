import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startTestApp } from '../helpers/testApp.js';
import { backup, findProgram, settingsFor } from '../../scripts/backup.js';
import { isSameDatabase, restore } from '../../scripts/restore.js';

test('the password stays out of commands, and Neon is reached directly', () => {
  assert.deepStrictEqual(settingsFor('postgresql://me:p%40ss@ep-x-pooler.c-2.neon.tech/shop?sslmode=require&channel_binding=require'), {
    PGHOST: 'ep-x.c-2.neon.tech', PGPORT: '5432', PGUSER: 'me', PGPASSWORD: 'p@ss', PGDATABASE: 'shop', PGSSLMODE: 'require', PGCHANNELBINDING: 'require',
  });
});

test('the live database is recognised, pooled or not', () => {
  const live = 'postgresql://a:b@ep-x-pooler.neon.tech/shop?sslmode=require';
  assert.ok(isSameDatabase('postgresql://c:d@ep-x.neon.tech/shop', live));
  assert.ok(!isSameDatabase('postgresql://a:b@ep-y.neon.tech/shop', live));
});

test('A backup brings lost data back', async (t) => {
  const app = await startTestApp();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bizai-backup-'));
  t.after(async () => {
    await app.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const newest = Number(spawnSync(findProgram('pg_dump') || 'pg_dump', ['--version'], { encoding: 'utf8' }).stdout?.match(/\d+/)?.[0]);
  const { rows: [{ version }] } = await app.db.raw("select current_setting('server_version_num')::int / 10000 as version");
  if (!(newest >= version)) return t.skip(`needs pg_dump ${version}`);

  const { business } = await app.createOwner('owner');
  await app.db('products').insert({ business_id: business.id, name: 'ጫማ', price: 1500 });
  const file = backup(process.env.DATABASE_URL, folder);
  assert.deepStrictEqual(fs.readdirSync(folder), [path.basename(file)]);

  await app.db('businesses').del();
  restore(file, process.env.DATABASE_URL);
  assert.strictEqual((await app.db('products').first()).name, 'ጫማ');

  assert.throws(() => backup('postgresql://nobody:x@127.0.0.1:1/none', folder));
  assert.strictEqual(fs.readdirSync(folder).length, 1, 'nothing unfinished is left');
  return null;
});
