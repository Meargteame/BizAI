const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { startTestApp, aiReply } = require('../helpers/testApp');

test('Channel webhooks reject forged, unauthorized and replayed messages', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model' } });
  t.after(() => app.close());
  app.ai.handler = () => aiReply('Selam');
  const { request, db } = app;

  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const secretOf = async (o) => (await request('GET', '/api/integrations/telegram/webhook-secret', { token: o.token })).body?.data?.secret_token;
  const secret = await secretOf(first);

  let nextUpdate = 1000;
  const update = (text = 'hello', id = nextUpdate++) => ({
    update_id: id, message: { chat: { id: 42 }, from: { id: 42, first_name: 'Sara' }, text },
  });
  const telegram = (body, { token = secret, business = first.business.id } = {}) =>
    request('POST', `/api/integrations/telegram/webhook${business ? `?business_id=${business}` : ''}`, {
      body, headers: token ? { 'X-Telegram-Bot-Api-Secret-Token': token } : {},
    });
  const footprint = async () => ({
    customers: +(await db('customers').count('id as n').first()).n,
    leads: +(await db('leads').count('id as n').first()).n,
    ai: app.ai.calls.length,
  });

  await t.test('Telegram: forged requests are refused with no side effects', async () => {
    const before = await footprint();
    const cases = {
      'no secret': [update(), { token: null }],
      'wrong secret': [update(), { token: 'a'.repeat(64) }],
      'another business\'s secret': [update(), { token: await secretOf(second) }],
      'no business': [update(), { business: null }],
      'malformed business': [update(), { business: 'abc' }],
      'unknown business': [update(), { business: crypto.randomUUID() }],
    };
    for (const [label, args] of Object.entries(cases)) {
      assert.strictEqual((await telegram(...args)).status, 401, label);
    }
    assert.deepStrictEqual(await footprint(), before);
  });

  await t.test('Telegram: a genuine message is answered', async () => {
    const res = await telegram(update('Do you deliver?'));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.method, 'sendMessage');
    assert.strictEqual(res.body.text, 'Selam');
    assert.strictEqual((await db('leads').where({ business_id: first.business.id })).length, 1);
    assert.strictEqual((await db('leads').where({ business_id: second.business.id })).length, 0);
  });

  await t.test('Telegram: a replayed update is ignored, even when sent in parallel', async () => {
    const body = update('one time only');
    const calls = app.ai.calls.length;
    const results = await Promise.all(Array.from({ length: 5 }, () => telegram(body)));
    // 503 means "still being handled, ask again"; Telegram then retries.
    assert.ok(results.every((r) => [200, 503].includes(r.status)));
    assert.strictEqual(results.filter((r) => r.body?.method === 'sendMessage').length, 1);
    const later = await telegram(body);
    assert.strictEqual(later.status, 200);
    assert.notStrictEqual(later.body?.method, 'sendMessage');
    assert.strictEqual(app.ai.calls.length, calls + 1);
  });

  await t.test('Telegram: two businesses may receive the same update ID', async () => {
    const body = update('shared id', 77);
    assert.strictEqual((await telegram(body)).body.method, 'sendMessage');
    const other = await telegram(body, { token: await secretOf(second), business: second.business.id });
    assert.strictEqual(other.body.method, 'sendMessage');
  });

  await t.test('Telegram: an update without an ID is rejected', async () => {
    const { update_id, ...body } = update();
    assert.strictEqual((await telegram(body)).status, 400);
  });

  await t.test('Telegram: a failed update can be retried', async () => {
    const body = update('x');
    body.message.chat = { id: 1 };
    body.message.from = { id: 99, first_name: 'n'.repeat(300) }; // too long for the column
    assert.strictEqual((await telegram(body)).status, 500);
    body.message.from = { id: 99, first_name: 'Sara' };
    assert.strictEqual((await telegram(body)).body.method, 'sendMessage');
  });

  await t.test('the webhook secret is only shown to a logged-in owner', async () => {
    assert.match(secret, /^[A-Za-z0-9_-]{32,256}$/);
    assert.strictEqual((await request('GET', '/api/integrations/telegram/webhook-secret')).status, 401);
    const status = await request('GET', '/api/integrations/status', { token: first.token });
    assert.ok(!status.text.includes(secret));
    assert.strictEqual(status.body.data.telegram.connected, false, 'no bot is connected under Integrations');
    assert.strictEqual(status.body.data.whatsapp.connected, false);
  });

  await db('channel_connections').insert({ business_id: first.business.id, channel: 'whatsapp', external_id: '10001' });
  const waBody = (id, from = '251911000000') => JSON.stringify({
    entry: [{ changes: [{ value: {
      metadata: { phone_number_id: '10001' }, messages: [{ id, type: 'text', from, text: { body: 'hi' } }],
    } }] }],
  });
  const sign = (raw, key = 'test-app-secret') => `sha256=${crypto.createHmac('sha256', key).update(raw).digest('hex')}`;
  const whatsapp = (raw, signature, business = first.business.id) =>
    request('POST', `/api/integrations/whatsapp/webhook?business_id=${business}`, {
      raw, headers: signature ? { 'X-Hub-Signature-256': signature } : {},
    });

  await t.test('WhatsApp: unsigned, wrongly signed and altered requests are refused', async () => {
    const before = await footprint();
    const raw = waBody('wamid.1');
    assert.strictEqual((await whatsapp(raw)).status, 401);
    assert.strictEqual((await whatsapp(raw, sign(raw, 'wrong'))).status, 401);
    assert.strictEqual((await whatsapp(waBody('wamid.2'), sign(raw))).status, 401);
    assert.deepStrictEqual(await footprint(), before);
  });

  await t.test('WhatsApp: a signed message is accepted once, for one business only', async () => {
    const raw = waBody('wamid.3');
    const count = async (o) => (await db('leads').where({ business_id: o.business.id, source: 'whatsapp' })).length;
    assert.strictEqual((await whatsapp(raw, sign(raw))).status, 200);
    assert.strictEqual((await whatsapp(raw, sign(raw))).status, 200);
    assert.strictEqual((await whatsapp(raw, sign(raw), second.business.id)).status, 200);
    assert.strictEqual(await count(first), 1);
    assert.strictEqual(await count(second), 0);
  });

  await t.test('WhatsApp: setup verification needs the right token', async () => {
    const verify = (token) => request('GET', `/api/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=123`);
    assert.strictEqual((await verify('wrong')).status, 403);
    const ok = await verify('test-verify-token');
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.text, '123');
  });
});
