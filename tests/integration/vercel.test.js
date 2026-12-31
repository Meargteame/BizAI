/** What must hold on a host that runs several copies of the app and freezes them between requests. */
import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startTestApp, ROOT } from '../helpers/testApp.js';

test('Running on Vercel', async (t) => {
  const app = await startTestApp({ realServer: false });
  t.after(() => app.close());
  const { db } = app;
  const { rateLimit } = await import('#server/rateLimit.js');
  const ask = async (limit, ip, status = 200) => {
    const req = { ip, finished: [] };
    const refused = await limit(req);
    await Promise.all(req.finished.map((task) => task({ status: refused?.status || status })));
    return refused;
  };
  const run = (script, env) => {
    const r = spawnSync(process.execPath, script, { cwd: ROOT, encoding: 'utf8', timeout: 60000, env: { ...process.env, NODE_ENV: '', ...env } });
    return { code: r.status, text: r.stdout + r.stderr };
  };

  await t.test('copies of the app count a limit together, also at the same moment', async () => {
    const options = { name: 'shared', windowMs: 60000, max: 10, message: 'Too many' };
    const copies = [rateLimit(options), rateLimit(options)];
    const answers = await Promise.all(Array.from({ length: 24 }, (_, i) => ask(copies[i % 2], '1.1.1.1')));
    assert.strictEqual(answers.filter(Boolean).length, 14);
    const wait = Number(answers.find(Boolean).headers.get('Retry-After'));
    assert.ok(wait > 0 && wait <= 60);
    assert.strictEqual(await ask(copies[0], '2.2.2.2'), null, 'someone else is not affected');
    assert.strictEqual(await ask(rateLimit({ ...options, name: 'other' }), '1.1.1.1'), null);
  });

  await t.test('a new time window starts from zero', async () => {
    const limit = rateLimit({ name: 'window', windowMs: 60000, max: 1, message: 'Too many' });
    assert.strictEqual(await ask(limit, 'a'), null);
    assert.ok(await ask(limit, 'a'));
    await db('rate_limits').where({ name: 'window' }).update({ reset_at: new Date(Date.now() - 1000) });
    assert.strictEqual(await ask(limit, 'a'), null);
    assert.ok(await ask(limit, 'a'));
  });

  await t.test('successes can be left out, and no address is stored', async () => {
    const limit = rateLimit({ name: 'failures', windowMs: 60000, max: 2, failuresOnly: true, message: 'Too many' });
    for (let i = 0; i < 5; i++) assert.strictEqual(await ask(limit, '3.3.3.3'), null);
    for (let i = 0; i < 2; i++) assert.strictEqual(await ask(limit, '3.3.3.3', 401), null);
    assert.ok(await ask(limit, '3.3.3.3', 401));
    assert.ok(!JSON.stringify(await db('rate_limits')).includes('3.3.3.3'));
  });

  await t.test('idle database connections are closed before the server is frozen', () => {
    const { code, text } = run(['--input-type=module', '-e', `
      const { default: db } = await import('#server/db/connection.js');
      await Promise.all([db.raw('select 1'), db.raw('select 1')]);
      const { pool } = db.client;
      // One connection can serve both queries when it is free before the second is open
      const open = pool.numUsed() + pool.numFree();
      await new Promise((r) => setTimeout(r, 2000));
      console.log('open', open, 'later', pool.numUsed() + pool.numFree());
      await db.raw('select 1');
      process.exit(0);`], { VERCEL: '1' });
    assert.strictEqual(code, 0, text);
    assert.match(text, /open [12] later 0/);
  });

  await t.test('only the real site uses the public address', () => {
    const address = (env) => run(['--input-type=module', '-e', "console.log('=' + (await import('#server/config.js')).default.publicUrl)"],
      { PUBLIC_URL: '', VERCEL_PROJECT_PRODUCTION_URL: 'bizai.vercel.app', ...env }).text;
    assert.match(address({ VERCEL_ENV: 'production' }), /=https:\/\/bizai\.vercel\.app\n/);
    assert.match(address({ VERCEL_ENV: 'preview' }), /=\n/);
    assert.match(address({ VERCEL_ENV: 'production', PUBLIC_URL: 'https://shop.example' }), /=https:\/\/shop\.example\n/);
  });

  await t.test('a deployment needs complete settings, and only the real site updates the database', () => {
    const check = (env) => run([path.join('scripts', 'checkDeploy.js')], { VERCEL_ENV: 'production', ...env });
    const incomplete = check({ NODE_ENV: 'production', DATABASE_URL: '', JWT_SECRET: 'short', CHANNEL_WEBHOOK_SECRET: '' });
    assert.strictEqual(incomplete.code, 1);
    for (const name of ['DATABASE_URL', 'JWT_SECRET', 'CHANNEL_WEBHOOK_SECRET']) assert.match(incomplete.text, new RegExp(name));
    const local = check({});
    assert.deepStrictEqual([local.code, /leads to localhost/.test(local.text)], [1, true], local.text);
    const complete = check({ DATABASE_URL: 'postgresql://u:secret-password@db.example/x' });
    assert.deepStrictEqual([complete.code, /complete/.test(complete.text), /secret-password/.test(complete.text)], [0, true, false], complete.text);
    assert.strictEqual(check({ VERCEL_ENV: 'preview', JWT_SECRET: '' }).code, 0);

    const preview = run([path.join('scripts', 'migrate.js'), '--deploy'], { VERCEL_ENV: 'preview' });
    assert.deepStrictEqual([preview.code, /left alone/.test(preview.text)], [0, true], preview.text);
    const real = run([path.join('scripts', 'migrate.js'), '--deploy'], { VERCEL_ENV: 'production' });
    assert.deepStrictEqual([real.code, /up to date/.test(real.text)], [0, true], real.text);
  });
});
