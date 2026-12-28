import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('Telegram conversations appear in the inbox', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite' } });
  t.after(() => app.close());
  const { request, db } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  app.ai.handler = () => aiReply('We open at 8.');

  let update = 1;
  const telegram = (text, { from = 1, chat = from, name = 'Sara', o = first, id = update++, ...extra } = {}) =>
    request('POST', `/api/integrations/telegram/webhook?business_id=${o.business.id}`, {
      headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(o.business.id) },
      body: { update_id: id, message: { chat: { id: chat }, from: { id: from, first_name: name }, text, ...extra } },
    });
  const inbox = async (o = first) => (await request('GET', '/api/conversations?channel=telegram', { token: o.token })).body.data;
  const open = async (id, o = first) => request('GET', `/api/conversations/${id}`, { token: o.token });
  const said = async (id) => (await open(id)).body.data.messages.map((m) => [m.role, m.content]);
  const sentToAI = () => app.ai.calls.at(-1).body.contents.map((c) => c.parts[0].text);
  const reset = async () => { await db('conversations').del(); };

  /** Runs `action` while the database refuses one kind of change. */
  const whileFailing = async (change, table, action) => {
    await db.raw("create or replace function fail() returns trigger language plpgsql as $$ begin raise exception 'database lost'; end $$");
    await db.raw(`create trigger failing before ${change} on ?? for each row execute function fail()`, [table]);
    try { return await action(); } finally { await db.raw('drop trigger failing on ??', [table]); }
  };

  await t.test('the owner sees the question, the reply and who asked', async () => {
    await telegram('When do you open?');
    const [conv, ...rest] = await inbox();
    assert.strictEqual(rest.length, 0);
    assert.strictEqual(conv.customer_name, 'Sara');
    assert.strictEqual(conv.title, 'When do you open?');
    assert.strictEqual(conv.last_message.content, 'We open at 8.');
    assert.deepStrictEqual(await said(conv.id), [['user', 'When do you open?'], ['assistant', 'We open at 8.']]);
    assert.strictEqual((await open(conv.id)).body.data.lead.source, 'telegram');
  });

  await t.test('later messages continue the conversation, and the AI remembers it', async () => {
    const [{ id, updated_at }] = await inbox();
    await telegram('And on Sunday?');
    const [conv, ...rest] = await inbox();
    assert.strictEqual(rest.length, 0);
    assert.strictEqual(conv.id, id);
    assert.ok(conv.updated_at > updated_at);
    assert.strictEqual((await said(id)).length, 4);
    assert.deepStrictEqual(sentToAI(), ['When do you open?', 'We open at 8.', 'And on Sunday?']);
  });

  await t.test('another person with the same name gets their own conversation', async () => {
    await telegram('Hello', { from: 2 });
    assert.strictEqual((await inbox()).length, 2);
    assert.deepStrictEqual(sentToAI(), ['Hello']);
  });

  await t.test('private messages never reach a group chat', async () => {
    await reset();
    await telegram('My private question');
    await telegram('Hello group', { chat: -500 });
    assert.deepStrictEqual(sentToAI(), ['Hello group']);
    assert.strictEqual((await inbox()).length, 2);
  });

  await t.test('businesses cannot see each other\'s conversations', async () => {
    await reset();
    await telegram('For the first shop');
    const [conv] = await inbox();
    assert.strictEqual((await inbox(second)).length, 0);
    assert.strictEqual((await open(conv.id, second)).status, 404);
    await telegram('For the second shop', { o: second });
    assert.deepStrictEqual(sentToAI(), ['For the second shop']);
    assert.strictEqual((await inbox()).length, 1);
  });

  await t.test('a website visitor cannot write into a Telegram conversation', async () => {
    const [conv] = await inbox();
    const res = await request('POST', `/api/public/chat/${first.business.slug}`, { body: { message: 'intruder', conversation_id: conv.id } });
    assert.notStrictEqual(res.body.data.conversation_id, conv.id);
    await db('conversations').where({ id: conv.id }).update({ lead_id: null });
    await request('POST', `/api/public/leads/${first.business.slug}`, { body: { name: 'X', phone: '+251911000000', conversation_id: conv.id } });
    const after = (await open(conv.id)).body.data;
    assert.strictEqual(after.lead_id, null);
    assert.ok(!JSON.stringify(after.messages).includes('intruder'));
  });

  await t.test('parallel first messages share one conversation', async () => {
    await reset();
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((text) => telegram(text, { from: 30 })));
    const [conv, ...rest] = await inbox();
    assert.strictEqual(rest.length, 0);
    assert.strictEqual((await said(conv.id)).length, 10);
  });

  await t.test('a repeated update is stored once', async () => {
    await reset();
    await telegram('once', { id: 9000 });
    await telegram('once', { id: 9000 });
    assert.strictEqual((await said((await inbox())[0].id)).length, 2);
  });

  await t.test('a failed update is stored once after the retry', async () => {
    await reset();
    const failed = await whileFailing('insert or update', 'ai_daily_usage', () => telegram('try me', { id: 9001 }));
    assert.strictEqual(failed.status, 500);
    assert.strictEqual((await telegram('try me', { id: 9001 })).status, 200);
    const [conv] = await inbox();
    assert.deepStrictEqual((await said(conv.id)).map(([role]) => role), ['user', 'assistant']);
    assert.deepStrictEqual(sentToAI(), ['try me']);
  });

  await t.test('a message cut short by a crash is answered on the retry, without copies', async () => {
    await reset();
    await telegram('before');
    const [conv] = await inbox();
    // What a server that died after storing the question leaves behind.
    await db('webhook_events').insert({ business_id: first.business.id, channel: 'telegram', scope: first.business.id, event_id: '9002' });
    await db('messages').insert({ conversation_id: conv.id, role: 'user', content: 'crashed', external_id: '9002' });
    assert.strictEqual((await telegram('crashed', { id: 9002 })).status, 503, 'may still be in progress');

    await db('webhook_events').where({ event_id: '9002' }).update({ created_at: db.raw("now() - interval '10 minutes'") });
    assert.strictEqual((await telegram('crashed', { id: 9002 })).body.method, 'sendMessage');
    assert.deepStrictEqual((await said(conv.id)).map(([, content]) => content), ['before', 'We open at 8.', 'crashed', 'We open at 8.']);
    assert.strictEqual((await telegram('crashed', { id: 9002 })).body?.method, undefined);
  });

  await t.test('a failure after the reply leaves no reply behind', async () => {
    await reset();
    const failed = await whileFailing('update', 'webhook_events', () => telegram('late failure', { id: 9003 }));
    assert.strictEqual(failed.status, 500);
    assert.strictEqual((await telegram('late failure', { id: 9003 })).status, 200);
    assert.strictEqual((await said((await inbox())[0].id)).length, 2);
  });

  await t.test('pressing Start gets a welcome, not an AI answer or a lead', async () => {
    await reset();
    const calls = app.ai.calls.length;
    for (const text of ['/start', '/start promo_1', '/start@shop_bot']) {
      assert.match((await telegram(text, { from: 40 })).body.text, /^Welcome to first shop!/);
    }
    assert.strictEqual(app.ai.calls.length, calls);
    assert.strictEqual((await inbox()).length, 0);
    await telegram('How much is the red dress?', { from: 40 });
    const [conv] = await inbox();
    assert.strictEqual(conv.title, 'How much is the red dress?');
    assert.strictEqual((await open(conv.id)).body.data.lead.interest, 'How much is the red dress?');
  });

  await t.test('a question written under a photo is answered', async () => {
    await reset();
    await telegram(undefined, { caption: 'How much is this?' });
    assert.deepStrictEqual((await said((await inbox())[0].id))[0], ['user', '[Attachment] How much is this?']);
    assert.strictEqual((await telegram(undefined)).status, 200, 'a photo without text is ignored');
  });

  await t.test('the dashboard counts a returning customer as a conversation today', async () => {
    await reset();
    const today = async () => (await request('GET', '/api/analytics/dashboard', { token: first.token })).body.data.cards.conversations;
    await telegram('last week');
    await db('conversations').update({ created_at: db.raw("now() - interval '7 days'") });
    await db('messages').update({ created_at: db.raw("now() - interval '7 days'") });
    assert.strictEqual(await today(), 0);
    await telegram('today');
    await telegram('today again');
    assert.strictEqual(await today(), 1);
    const { body } = await request('GET', '/api/analytics?period=today', { token: first.token });
    assert.strictEqual(body.data.total_conversations, 1);
    assert.strictEqual(body.data.conversation_volume.at(-1).count, 1);
  });

  await t.test('a notice is stored as a notice, not as an AI answer', async () => {
    await reset();
    app.ai.handler = () => new Response('{}', { status: 500 });
    const sent = (await telegram('Hi')).body.text;
    app.ai.handler = () => aiReply('ok');
    assert.deepStrictEqual(await said((await inbox())[0].id), [['user', 'Hi'], ['system', sent]]);
  });

  await t.test('a closed conversation is not reopened', async () => {
    const [conv] = await inbox();
    await request('PUT', `/api/conversations/${conv.id}`, { token: first.token, body: { status: 'closed' } });
    await telegram('Back again');
    assert.strictEqual((await inbox()).length, 2);
    assert.deepStrictEqual(sentToAI(), ['Back again']);
  });

  await t.test('a very long reply is shortened to what Telegram accepts', async () => {
    await reset();
    app.ai.handler = () => aiReply(`${'x'.repeat(4094)}😀${'y'.repeat(100)}`);
    const sent = (await telegram('Tell me everything')).body.text;
    assert.ok(sent.length <= 4096);
    assert.ok(sent.isWellFormed());
    assert.ok(sent.endsWith('…'));
    assert.strictEqual((await said((await inbox())[0].id))[1][1], sent);
  });
});
