const test = require('node:test');
const assert = require('node:assert');
const { startTestApp, aiReply } = require('../helpers/testApp');

test('Telegram conversations appear in the inbox', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite' } });
  t.after(() => app.close());
  const { request, db } = app;
  const { telegramSecretFor } = require('../../src/lib/webhookAuth');
  const budget = require('../../src/services/aiBudget');
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  app.ai.handler = () => aiReply('We open at 8.');

  let update = 1;
  const telegram = (text, { from = 1, chat = from, name = 'Sara', o = first, id = update++ } = {}) =>
    request('POST', `/api/integrations/telegram/webhook?business_id=${o.business.id}`, {
      headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(o.business.id) },
      body: { update_id: id, message: { chat: { id: chat }, from: { id: from, first_name: name }, text } },
    });
  const inbox = async (o = first) => (await request('GET', '/api/conversations?channel=telegram', { token: o.token })).body.data;
  const open = async (id, o = first) => request('GET', `/api/conversations/${id}`, { token: o.token });
  const said = async (id) => (await open(id)).body.data.messages.map((m) => [m.role, m.content]);
  const sentToAI = () => app.ai.calls.at(-1).body.contents.map((c) => c.parts[0].text);
  const reset = async () => { await db('conversations').del(); };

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
    const { reserve } = budget;
    budget.reserve = async () => { throw new Error('database lost'); };
    assert.strictEqual((await telegram('try me', { id: 9001 })).status, 500);
    budget.reserve = reserve;
    assert.strictEqual((await telegram('try me', { id: 9001 })).status, 200);
    const [conv] = await inbox();
    assert.deepStrictEqual((await said(conv.id)).map(([role]) => role), ['user', 'assistant']);
    assert.deepStrictEqual(sentToAI(), ['try me']);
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
