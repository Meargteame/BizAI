import test from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { execFile } from 'node:child_process';
import { startTestApp, ROOT } from '../helpers/testApp.js';

test('Access hardening', async (t) => {
  const app = await startTestApp({ env: { CONTACT_EMAIL: 'help@bizai.example' } });
  t.after(() => app.close());
  const { request } = app;
  const owner = await app.createOwner('owner');

  await t.test('password guessing is throttled without locking out other accounts', async () => {
    const other = await app.createOwner('other');
    const login = (email, password) => request('POST', '/api/auth/login', { body: { email, password } });
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await login(owner.email, `wrong-${i}`)).status);
    assert.deepStrictEqual(codes, [...Array(10).fill(401), 429, 429]);
    assert.strictEqual((await login(other.email, other.password)).status, 200);
  });

  await t.test('one network cannot make accounts without end', async () => {
    const register = (n, password = 'Password123!') => request('POST', '/api/auth/register', { body: { name: 'Script', email: `script-${n}@example.com`, password } });
    assert.strictEqual((await register(0, 'short')).status, 422, 'typing mistakes do not count');
    assert.strictEqual((await register(1)).status, 201);
    const counted = app.db('rate_limits').where({ name: 'register' });
    assert.deepStrictEqual((await counted.clone()).map((r) => r.count), [1]);
    await counted.clone().update({ count: 29 }); // hashing 30 passwords takes long
    assert.deepStrictEqual([(await register(2)).status, (await register(3)).status], [201, 429]);
  });

  await t.test('a session lasts 30 days', () => {
    const { iat, exp } = jwt.decode(owner.token);
    assert.strictEqual(exp - iat, 30 * 24 * 60 * 60);
  });

  await t.test('a password reset without email set up says whom to ask', async () => {
    const res = await request('POST', '/api/auth/forgot-password', { body: { email: owner.email } });
    assert.strictEqual(res.status, 503);
    assert.match(res.body.error, /write to help@bizai\.example/);
  });

  await t.test('tokens signed with the old published default are rejected', async () => {
    const { id } = await app.db('users').where({ email: owner.email }).first('id');
    const forged = jwt.sign({ userId: id }, 'dev-secret-change-me');
    assert.strictEqual((await request('GET', '/api/auth/me', { token: forged })).status, 401);
  });

  await t.test('malformed IDs are a 404, not a server error', async () => {
    for (const r of ['customers', 'leads', 'appointments', 'conversations', 'products', 'knowledge']) {
      assert.strictEqual((await request('GET', `/api/${r}/abc`, { token: owner.token })).status, 404, r);
    }
  });

  await t.test('oversized public chat messages are refused', async () => {
    const res = await request('POST', `/api/public/chat/${owner.business.slug}`, { body: { message: 'a'.repeat(4001) } });
    assert.strictEqual(res.status, 422);
  });

  // Resolves to true if the module loads (or the script finishes) without error.
  const loads = (file, env) => new Promise((resolve) => {
    execFile(process.execPath, ['-e', `require(${JSON.stringify(path.join(ROOT, file))})`], {
      cwd: ROOT, env: { ...process.env, ...env }, timeout: 20000,
    }, (err, stdout, stderr) => resolve(!err || stderr));
  });

  await t.test('production refuses to start with a missing or placeholder JWT secret', async () => {
    const secrets = ['', 'short', 'dev-secret-change-me', 'please-change-this-value-to-something-random', 'f'.repeat(64)];
    const started = await Promise.all(secrets.map((JWT_SECRET) => loads('src/server/config.js', { NODE_ENV: 'production', JWT_SECRET })));
    assert.strictEqual(started.pop(), true);
    for (const error of started) assert.match(String(error), /JWT_SECRET must be a random value/);
  });

  await t.test('the seed script refuses production and remote databases', async () => {
    const before = (await app.db('users')).length;
    const refusals = await Promise.all([
      loads('scripts/seed.js', { NODE_ENV: 'production' }),
      loads('scripts/seed.js', { DATABASE_URL: 'postgresql://u:p@db.example.invalid:5432/x' }),
    ]);
    for (const error of refusals) assert.match(String(error), /Refusing to seed/);
    assert.strictEqual((await app.db('users')).length, before);
  });
});
