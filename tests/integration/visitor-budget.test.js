import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply, allAtOnce } from '../helpers/testApp.js';

test('One visitor cannot use up a business\'s AI budget', async (t) => {
  // $0.10 a day, so 20% is $0.02: about four calls in flight at once.
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', AI_DAILY_BUDGET_USD: '0.1', TRUST_PROXY_HOPS: '1',
  } });
  t.after(() => app.close());
  const { request, db } = app;
  const { networkOf } = await import('#server/lib/visitor.js');
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const id = first.business.id;
  const chat = async (ip, o = first) => (await request('POST', `/api/public/chat/${o.business.slug}`, {
    body: { message: 'Price?' }, headers: { 'X-Forwarded-For': ip },
  })).body.data;
  const visitors = (o = first) => db('ai_visitor_usage').where({ business_id: o.business.id });
  const used = async () => Number((await db('ai_daily_usage').where({ business_id: id }).first())?.cost_usd || 0);
  const reset = async () => { await db('ai_visitor_usage').del(); await db('ai_daily_usage').del(); };
  app.ai.handler = () => aiReply('ok');

  await t.test('a visitor over their share gets the notice; everyone else still gets answers', async () => {
    assert.strictEqual((await chat('1.1.1.1')).ai_status, 'ok');
    await visitors().update({ cost_usd: 0.02 });
    const [calls, before] = [app.ai.calls.length, await used()];

    const refused = await chat('1.1.1.1');
    assert.strictEqual(refused.ai_status, 'limited');
    assert.match(refused.reply, /can't answer automatically/);
    assert.strictEqual(app.ai.calls.length, calls);
    assert.strictEqual(await used(), before, 'a refused visitor does not touch the shared budget');

    assert.strictEqual((await chat('2.2.2.2')).ai_status, 'ok');
    assert.strictEqual((await chat('1.1.1.1', second)).ai_status, 'ok', 'the share is counted per business');
  });

  await t.test('parallel requests go over the share by one call at most', async () => {
    await reset();
    const calls = app.ai.calls.length;
    const results = await allAtOnce(app.ai, 15, () => chat('1.1.1.1'));
    const ok = results.filter((r) => r.ai_status === 'ok').length;
    assert.strictEqual(ok, 4);
    assert.strictEqual(app.ai.calls.length - calls, ok);
  });

  await t.test('switching address inside one IPv6 network does not help', async () => {
    await reset();
    await chat('2001:db8:1:2::1');
    await chat('2001:db8:1:2:ffff:1:2:3');
    assert.strictEqual((await visitors()).length, 1);
    await chat('2001:db8:1:3::1');
    assert.strictEqual((await visitors()).length, 2);
  });

  await t.test('addresses are grouped correctly', () => {
    const same = '2001:db8:0:0::/64';
    assert.strictEqual(networkOf('2001:db8::1'), same);
    assert.strictEqual(networkOf('2001:0DB8:0000:0000:1:2:3:4'), same);
    assert.strictEqual(networkOf('::ffff:10.0.0.1'), '10.0.0.1');
    assert.strictEqual(networkOf('10.0.0.1'), '10.0.0.1');
    assert.strictEqual(networkOf('::1'), '0:0:0:0::/64');
    assert.strictEqual(networkOf('fe80::1%eth0'), 'fe80:0:0:0::/64');
    assert.strictEqual(networkOf('64:ff9b::1.2.3.4'), '64:ff9b:0:0::/64');
    assert.strictEqual(networkOf('10.0.0.1:51001'), '10.0.0.1');
    assert.strictEqual(networkOf('[2001:db8::1]:443'), same);
    assert.strictEqual(networkOf(undefined), 'unknown');
    assert.strictEqual(networkOf('spoofed'), 'unknown');
  });

  await t.test('no address is stored', async () => {
    await reset();
    await chat('203.0.113.77');
    const [row] = await visitors();
    assert.match(row.visitor_key, /^[0-9a-f]{64}$/);
    assert.ok(!JSON.stringify(row).includes('203.0.113'));
  });

  await t.test('a call the provider refuses costs the visitor nothing', async () => {
    await reset();
    app.ai.handler = () => new Response('{}', { status: 500 });
    await chat('1.1.1.1');
    app.ai.handler = () => aiReply('ok');
    assert.strictEqual(Number((await visitors().first()).cost_usd), 0);
  });

  await t.test('when the shop\'s budget is gone, the visitor is not charged', async () => {
    await reset();
    await chat('1.1.1.1');
    await db('ai_daily_usage').where({ business_id: id }).update({ cost_usd: 0.1 });
    const before = await visitors();
    assert.strictEqual((await chat('1.1.1.1')).ai_status, 'limited');
    assert.strictEqual((await chat('9.9.9.9')).ai_status, 'limited');
    assert.deepStrictEqual(await visitors(), before);
  });

  await t.test('the owner is not limited to a visitor\'s share', async () => {
    await reset();
    const res = await request('POST', '/api/ai/chat', { token: first.token, body: { message: 'Hello' } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await visitors()).length, 0);
  });

  await t.test('yesterday\'s visitor records are deleted, for this business only', async () => {
    await reset();
    await chat('1.1.1.1');
    await chat('1.1.1.1', second);
    await db('ai_visitor_usage').update({ day: db.raw('day - 1') });
    await db('ai_daily_usage').update({ day: db.raw('day - 1') });
    assert.strictEqual((await chat('2.2.2.2')).ai_status, 'ok');
    assert.strictEqual((await visitors()).length, 1);
    assert.strictEqual((await visitors(second)).length, 1);
  });

  await t.test('Telegram: each person has their own share', async () => {
    await reset();
    const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
    let update = 1;
    const telegram = (from) => request('POST', `/api/integrations/telegram/webhook?business_id=${id}`, {
      headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(id) },
      body: { update_id: update++, message: { chat: { id: from }, from: { id: from, first_name: 'A' }, text: 'hi' } },
    });
    assert.strictEqual((await telegram(1)).body.text, 'ok');
    await visitors().update({ cost_usd: 0.02 });
    assert.match((await telegram(1)).body.text, /can't answer automatically/);
    assert.strictEqual((await telegram(2)).body.text, 'ok');
  });
});
