const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { startTestApp, BACKEND, SRC } = require('../helpers/testApp');

test('Channel messages reach the right customer and the right business', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { request, db } = app;
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const customers = (o) => db('customers').where({ business_id: o.business.id }).orderBy('created_at');
  const leads = (o) => db('leads').where({ business_id: o.business.id });
  const reset = () => db('businesses').then(async () => { await db('leads').del(); await db('customers').del(); });

  const secrets = {};
  for (const o of [first, second]) {
    secrets[o.business.id] = (await request('GET', '/api/integrations/telegram/webhook-secret', { token: o.token })).body.data.secret_token;
  }
  let update = 1;
  const telegram = (o, from, text = 'hello') => request('POST', `/api/integrations/telegram/webhook?business_id=${o.business.id}`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': secrets[o.business.id] },
    body: { update_id: update++, message: { chat: { id: 5 }, from, text } },
  });

  await t.test('Telegram: two people with the same name stay separate', async () => {
    await telegram(first, { id: 1, first_name: 'Sara' });
    await telegram(first, { id: 2, first_name: 'Sara' });
    assert.strictEqual((await customers(first)).length, 2);
    assert.strictEqual((await leads(first)).length, 2);
  });

  await t.test('Telegram: a person who changes their name stays one customer', async () => {
    await telegram(first, { id: 1, first_name: 'Sara B', username: 'new' });
    assert.strictEqual((await customers(first)).length, 2);
    assert.strictEqual((await leads(first)).length, 2);
  });

  await t.test('Telegram: a name never links to an existing customer', async () => {
    await reset();
    await db('customers').insert({ business_id: first.business.id, name: 'Abel', phone: '+251911222333' });
    await telegram(first, { id: 3, first_name: 'Abel' });
    assert.strictEqual((await customers(first)).length, 2);
  });

  await t.test('Telegram: the same person is a separate customer in each business', async () => {
    await telegram(second, { id: 3, first_name: 'Abel' });
    assert.strictEqual((await customers(second)).length, 1);
    assert.strictEqual((await customers(first)).length, 2);
  });

  await t.test('Telegram: parallel first messages create one customer and one lead', async () => {
    await reset();
    const results = await Promise.all(Array.from({ length: 8 }, () => telegram(first, { id: 9, first_name: 'Hana' })));
    assert.ok(results.every((r) => r.status === 200));
    assert.strictEqual((await customers(first)).length, 1);
    assert.strictEqual((await leads(first)).length, 1);
  });

  await t.test('an identity cannot point at another business\'s customer', async () => {
    const [customer] = await customers(first);
    await assert.rejects(
      db('channel_identities').insert({ business_id: second.business.id, customer_id: customer.id, channel: 'telegram', external_id: '9' }),
      { code: '23503' }
    );
  });

  const link = (slug, id) => new Promise((resolve) => {
    execFile(process.execPath, [path.join(SRC, 'scripts', 'linkWhatsApp.js'), slug, id], { cwd: BACKEND, env: process.env },
      (err, stdout, stderr) => resolve({ ok: !err, output: stdout + stderr }));
  });
  let wamid = 1;
  const message = (from, id = `wamid.${wamid++}`) => ({ id, type: 'text', from, text: { body: 'hi' } });
  const change = (phone_number_id, ...messages) => ({ value: { metadata: { phone_number_id }, messages } });
  const whatsapp = (changes, query = '') => {
    const raw = JSON.stringify({ entry: [{ changes }] });
    const signature = crypto.createHmac('sha256', 'test-app-secret').update(raw).digest('hex');
    return request('POST', `/api/integrations/whatsapp/webhook${query}`, { raw, headers: { 'X-Hub-Signature-256': `sha256=${signature}` } });
  };

  await t.test('WhatsApp: a number links to one business, and cannot be taken over', async () => {
    assert.ok((await link(first.business.slug, '10001')).ok);
    assert.ok((await link(first.business.slug, '10001')).ok, 'repeating is harmless');
    assert.ok((await link(second.business.slug, '20002')).ok);
    const taken = await link(second.business.slug, '10001');
    assert.ok(!taken.ok);
    assert.match(taken.output, /already linked to a different business/);
    assert.ok(!(await link('no-such-shop', '30003')).ok);
    assert.ok(!(await link(first.business.slug, 'abc')).ok);
    assert.strictEqual((await db('channel_connections')).length, 2);
  });

  await t.test('WhatsApp: the number decides the business, not the URL', async () => {
    await reset();
    const res = await whatsapp([change('10001', message('251911000001'))], `?business_id=${second.business.id}`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await leads(first)).length, 1);
    assert.strictEqual((await leads(second)).length, 0);
  });

  await t.test('WhatsApp: a message to an unlinked number changes nothing', async () => {
    await reset();
    const events = (await db('webhook_events')).length;
    for (const id of ['99999', undefined, 10001]) {
      const res = await whatsapp([change(id, message('251911000002'))], `?business_id=${first.business.id}`);
      assert.strictEqual(res.status, 200);
    }
    assert.strictEqual((await db('customers')).length, 0);
    assert.strictEqual((await db('leads')).length, 0);
    assert.strictEqual((await db('webhook_events')).length, events);
  });

  await t.test('WhatsApp: every message in a request is handled, one lead per person', async () => {
    await reset();
    await whatsapp([
      change('10001', message('251911000003'), message('251911000003'), message('251911000004')),
      { value: { metadata: { phone_number_id: '10001' }, statuses: [{}] } },
      change('20002', message('251911000003')),
    ]);
    assert.strictEqual((await leads(first)).length, 2);
    assert.strictEqual((await leads(second)).length, 1);
  });

  await t.test('WhatsApp: a known phone number is recognised', async () => {
    await reset();
    await db('customers').insert({ business_id: first.business.id, name: 'Liya', phone: '+251911000005' });
    await whatsapp([change('10001', message('251911000005'))]);
    const [lead] = await leads(first);
    assert.strictEqual((await customers(first)).length, 1);
    assert.strictEqual(lead.name, 'Liya');
  });

  await t.test('WhatsApp: a message lost in a crash is handled on the retry', async () => {
    await reset();
    const id = 'wamid.crash';
    const send = () => whatsapp([change('10001', message('251911000006', id))]);
    await db('webhook_events').insert({ business_id: first.business.id, channel: 'whatsapp', scope: 'global', event_id: id });
    assert.strictEqual((await send()).status, 503, 'may still be in progress');
    await db('webhook_events').where({ event_id: id }).update({ created_at: db.raw("now() - interval '10 minutes'") });
    assert.strictEqual((await send()).status, 200);
    assert.strictEqual((await leads(first)).length, 1);
  });

  await t.test('no lead is created when the owner has turned lead capture off', async () => {
    await reset();
    await db('businesses').where({ id: first.business.id }).update({ ai_can_capture_leads: false });
    await telegram(first, { id: 50, first_name: 'Selam' });
    await whatsapp([change('10001', message('251911000007'))]);
    assert.strictEqual((await customers(first)).length, 2);
    assert.strictEqual((await leads(first)).length, 0);
    await db('businesses').where({ id: first.business.id }).update({ ai_can_capture_leads: true });
  });

  await t.test('status shows WhatsApp only for a business with a linked number', async () => {
    const third = await app.createOwner('third');
    const status = async (o) => (await request('GET', '/api/integrations/status', { token: o.token })).body.data.whatsapp;
    assert.strictEqual((await status(first)).connected, true);
    assert.strictEqual((await status(third)).enabled, false);
    assert.strictEqual((await status(third)).connected, false);
  });
});
