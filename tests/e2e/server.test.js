/** What only the built Next.js server can get wrong. */
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startTestApp, aiReply, ROOT } from '../helpers/testApp.js';

test('The production server', async (t) => {
  const app = await startTestApp({ realServer: true, env: { CONTACT_EMAIL: 'privacy@bizai.example', LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_RATE_LIMIT_PER_MINUTE: '5' } });
  t.after(() => app.close());
  app.ai.handler = () => aiReply('ok');
  const { request } = app;
  const owner = await app.createOwner('owner');

  await t.test('visitors cannot dodge a limit by inventing addresses', async () => {
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await request('POST', `/api/public/leads/${owner.business.slug}`, { body: {}, headers: { 'X-Forwarded-For': `9.9.9.${i}` } })).status);
    assert.deepStrictEqual(codes, [422, 422, 422, 422, 422, 429, 429]);
  });

  await t.test('a limit counts together across routes', async () => {
    const res = await request('POST', `/api/public/chat/${owner.business.slug}`, { body: { message: 'Hi' } });
    assert.strictEqual(res.status, 429);
    assert.ok(Number(res.headers.get('retry-after')) > 0);
  });

  await t.test('the landing page arrives complete, before any script runs', async () => {
    const { status, text } = await request('GET', '/');
    assert.strictEqual(status, 200);
    assert.match(text, /Turn Conversations/);
    assert.match(text, /Frequently Asked/);
  });

  await t.test('the privacy page shows the address from the settings', async () => {
    const { status, text } = await request('GET', '/privacy');
    assert.strictEqual(status, 200);
    assert.match(text, /mailto:privacy@bizai\.example/);
    assert.match(text, /Gemini/);
  });

  await t.test('the terms are public and lead to the privacy page', async () => {
    const { status, text } = await request('GET', '/terms');
    assert.strictEqual(status, 200);
    assert.match(text, /<h1>Terms of Service<\/h1>/);
    assert.match(text, /href="\/privacy"/);
    assert.match(text, /mailto:privacy@bizai\.example/);
  });

  await t.test('unknown pages and API routes are a 404', async () => {
    const page = await request('GET', '/no-such-page');
    assert.strictEqual(page.status, 404);
    assert.match(page.text, /Page not found/);
    const api = await request('POST', '/api/no/such/route', { body: {} });
    assert.strictEqual(api.status, 404);
    assert.strictEqual(api.body.success, false);
    assert.strictEqual((await request('DELETE', '/api/health')).status, 405);
  });

  await t.test('unusable request bodies are refused', async () => {
    const login = (raw) => request('POST', '/api/auth/login', { raw });
    assert.strictEqual((await login('{"email":')).status, 400);
    assert.strictEqual((await login('null')).status, 400);
    assert.strictEqual((await login(`{"email":"${'a'.repeat(11 * 1024 * 1024)}"}`)).status, 413);
  });

  await t.test('answers with personal data are never kept by a cache', async () => {
    const me = await request('GET', '/api/auth/me', { token: owner.token });
    assert.strictEqual(me.status, 200);
    assert.strictEqual(me.headers.get('cache-control'), 'no-store');
  });

  await t.test('only the customer chat may be shown inside another website', async () => {
    const policy = async (page) => (await request('GET', page)).headers.get('content-security-policy');
    for (const page of ['/', '/login', '/dashboard', '/api/health']) assert.match(await policy(page), /frame-ancestors 'self'$/, page);
    const shop = await policy(`/shop/${owner.business.slug}`);
    assert.match(shop, /frame-ancestors 'self' https:\/\/web\.telegram\.org$/, 'only Telegram may show the shop');
    assert.match(shop, /script-src 'self' 'unsafe-inline' https:\/\/telegram\.org;/);
    assert.doesNotMatch(await policy('/login'), /telegram/);
    assert.match(await policy(`/c/${owner.business.slug}?widget=1`), /frame-ancestors \*$/);
    assert.strictEqual((await request('GET', '/login')).headers.get('x-content-type-options'), 'nosniff');
  });

  await t.test('the preview with sample data is not part of the build', async () => {
    assert.strictEqual((await request('GET', '/preview')).status, 404);
    const files = fs.readdirSync(path.join(ROOT, '.next', 'static'), { recursive: true })
      .map((f) => path.join(ROOT, '.next', 'static', f)).filter((f) => f.endsWith('.js'));
    assert.ok(files.length > 5);
    for (const file of files) {
      assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Open the dashboard now|Preview with sample data|Accounts do not work right now/i, file);
    }
  });

  await t.test('it refuses to start with an unsafe JWT secret', () => {
    const run = spawnSync(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'change-me', PORT: '0' }, encoding: 'utf8', timeout: 20000 });
    assert.notStrictEqual(run.status, 0);
    assert.match(run.stderr, /JWT_SECRET must be a random value/);
  });
});
