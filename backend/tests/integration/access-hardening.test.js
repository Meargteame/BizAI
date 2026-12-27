const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const { execFile } = require('node:child_process');
const { startTestApp, BACKEND, SRC } = require('../helpers/testApp');

test('Access hardening', async (t) => {
  const app = await startTestApp();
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
    execFile(process.execPath, ['-e', `require(${JSON.stringify(path.join(SRC, file))})`], {
      cwd: BACKEND, env: { ...process.env, ...env }, timeout: 20000,
    }, (err, stdout, stderr) => resolve(!err || stderr));
  });

  await t.test('production refuses to start with a missing or placeholder JWT secret', async () => {
    const secrets = ['', 'short', 'dev-secret-change-me', 'please-change-this-value-to-something-random', 'f'.repeat(64)];
    const started = await Promise.all(secrets.map((JWT_SECRET) => loads('config.js', { NODE_ENV: 'production', JWT_SECRET })));
    assert.strictEqual(started.pop(), true);
    for (const error of started) assert.match(String(error), /JWT_SECRET must be a random value/);
  });

  await t.test('the seed script refuses production and remote databases', async () => {
    const before = (await app.db('users')).length;
    const refusals = await Promise.all([
      loads('db/seed.js', { NODE_ENV: 'production' }),
      loads('db/seed.js', { DATABASE_URL: 'postgresql://u:p@db.example.invalid:5432/x' }),
    ]);
    for (const error of refusals) assert.match(String(error), /Refusing to seed/);
    assert.strictEqual((await app.db('users')).length, before);
  });
});
