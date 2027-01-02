/** What only the built Next.js server can get wrong. */
import test from 'node:test';
import assert from 'node:assert';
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

  await t.test('search engines and shared links get what they need', async () => {
    const slug = owner.business.slug;
    await app.db('products').insert({ business_id: owner.business.id, name: 'Shoe', price: 100 });
    assert.match((await request('GET', '/robots.txt')).text, /Sitemap: .+\/sitemap\.xml/);
    assert.match((await request('GET', '/sitemap.xml')).text, new RegExp(`/shop/${slug}</loc>`));
    for (const file of ['/favicon.ico', '/icon-192.png', '/manifest.webmanifest', '/opengraph-image.png']) {
      assert.strictEqual((await request('GET', file)).status, 200, file);
    }
    const home = (await request('GET', '/')).text;
    assert.match(home, /rel="canonical"/);
    assert.match(home, /property="og:image"/);
    assert.match(home, /application\/ld\+json/);
    const shop = (await request('GET', `/shop/${slug}`)).text;
    assert.match(shop, /property="og:image" content="[^"]+\/opengraph-image\.png"/);
    assert.match(shop, /"@type":"Store"/);
    assert.strictEqual((await request('GET', '/dashboard')).headers.get('x-robots-tag'), 'noindex');
    assert.strictEqual(home.includes('noindex'), false);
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

  await t.test('it refuses to start with an unsafe JWT secret', () => {
    const run = spawnSync(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'change-me', PORT: '0' }, encoding: 'utf8', timeout: 20000 });
    assert.notStrictEqual(run.status, 0);
    assert.match(run.stderr, /JWT_SECRET must be a random value/);
  });
});
