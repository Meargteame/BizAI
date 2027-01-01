import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

const TOKEN = `123456:${'a'.repeat(35)}`;

test('Owners can take over a conversation', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_URL: 'https://bizai.example' } });
  t.after(() => app.close());
  const { request, db } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  app.ai.handler = () => aiReply('AI answer');

  const as = (o, method, route, body) => request(method, `/api/conversations${route}`, { token: o.token, body });
  const chat = async (message, conversation_id) =>
    (await request('POST', `/api/public/chat/${first.business.slug}`, { body: { message, conversation_id } })).body.data;
  const said = async (id) => (await as(first, 'GET', `/${id}`)).body.data.messages.map((m) => [m.role, m.content]);
  let update = 1;
  const telegram = (text, from = 7) => request('POST', `/api/integrations/telegram/webhook?business_id=${first.business.id}`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(first.business.id) },
    body: { update_id: update++, message: { chat: { id: from }, from: { id: from, first_name: 'Sara' }, text } },
  });
  const telegramConversation = () => db('conversations').where({ channel: 'telegram' }).orderBy('created_at', 'desc').first();

  await t.test('web: the owner\'s reply reaches the customer and quiets the AI', async () => {
    const { conversation_id: id } = await chat('Hello');
    const res = await as(first, 'POST', `/${id}/reply`, { content: '  This is the owner.  ' });
    assert.strictEqual(res.status, 201);
    const hours = (new Date(res.body.data.ai_paused_until) - Date.now()) / 3600000;
    assert.ok(hours > 11.9 && hours <= 12);

    const page = await request('GET', `/api/public/chat/${first.business.slug}/${id}`);
    assert.deepStrictEqual(page.body.data.messages.map((m) => [m.role, m.content]),
      [['user', 'Hello'], ['assistant', 'AI answer'], ['owner', 'This is the owner.']]);
    assert.strictEqual(page.body.data.ai_paused, true);

    const calls = app.ai.calls.length;
    const next = await chat('Thanks', id);
    assert.strictEqual(next.ai_status, 'paused');
    assert.strictEqual(next.reply, null);
    assert.strictEqual(app.ai.calls.length, calls);
    assert.deepStrictEqual((await said(id)).at(-1), ['user', 'Thanks']);
  });

  await t.test('the AI can be paused and resumed, and then knows what the owner said', async () => {
    const { conversation_id: id } = await chat('Hello');
    await as(first, 'POST', `/${id}/reply`, { content: 'We are closed on Friday.' });
    assert.strictEqual((await as(first, 'PUT', `/${id}/ai`, { paused: false })).body.data.ai_paused_until, null);
    assert.strictEqual((await chat('And Saturday?', id)).ai_status, 'ok');
    const sent = app.ai.calls.at(-1).body.contents.map((c) => [c.role, c.parts[0].text]);
    assert.deepStrictEqual(sent.at(-2), ['model', 'We are closed on Friday.']);
    assert.strictEqual((await as(first, 'PUT', `/${id}/ai`, { paused: true })).status, 200);
    assert.strictEqual((await chat('Hi', id)).ai_status, 'paused');
    assert.strictEqual((await as(first, 'PUT', `/${id}/ai`, { paused: 'yes' })).status, 422);
  });

  await t.test('a forgotten pause ends by itself', async () => {
    const { conversation_id: id } = await chat('Hello');
    await as(first, 'PUT', `/${id}/ai`, { paused: true });
    await db('conversations').where({ id }).update({ ai_paused_until: db.raw("now() - interval '1 minute'") });
    assert.strictEqual((await chat('Anyone?', id)).ai_status, 'ok');
  });

  await t.test('an AI answer is dropped if the owner replied while it was written', async () => {
    const { conversation_id: id } = await chat('Hello');
    app.ai.handler = async () => {
      await as(first, 'POST', `/${id}/reply`, { content: 'I have this one.' });
      return aiReply('Too late');
    };
    const res = await chat('Question', id);
    app.ai.handler = () => aiReply('AI answer');
    assert.strictEqual(res.ai_status, 'paused');
    assert.ok(!JSON.stringify(await said(id)).includes('Too late'));
  });

  await t.test('Telegram: replying needs a connected bot', async () => {
    await telegram('Hi');
    const conv = await telegramConversation();
    const res = await as(first, 'POST', `/${conv.id}/reply`, { content: 'Hello' });
    assert.strictEqual(res.status, 409);
    assert.match(res.body.error, /Connect your Telegram bot/);
    assert.strictEqual((await telegramConversation()).ai_paused_until, null);
  });

  await t.test('Telegram: the reply is sent to the right chat, and the AI goes quiet', async () => {
    app.telegram.handler = () => ({ ok: true, result: { id: 123456, username: 'first_bot' } });
    assert.strictEqual((await request('POST', '/api/integrations/telegram/connection', { token: first.token, body: { token: TOKEN } })).status, 201);
    const conv = await telegramConversation();
    assert.strictEqual((await as(first, 'POST', `/${conv.id}/reply`, { content: 'Owner here' })).status, 201);
    assert.deepStrictEqual(app.telegram.calls.at(-1), { token: TOKEN, method: 'sendMessage', params: { chat_id: '7', text: 'Owner here' } });
    assert.deepStrictEqual((await said(conv.id)).at(-1), ['owner', 'Owner here']);

    const calls = app.ai.calls.length;
    const res = await telegram('Thank you');
    assert.strictEqual(res.status, 200);
    assert.notStrictEqual(res.body?.method, 'sendMessage');
    assert.strictEqual(app.ai.calls.length, calls);
    assert.deepStrictEqual((await said(conv.id)).at(-1), ['user', 'Thank you']);
  });

  await t.test('Telegram: a message that was not sent is not stored, and the owner is told why', async () => {
    await telegram('Hi', 8);
    const conv = await telegramConversation();
    const before = await said(conv.id);
    const failures = [
      [{ ok: false, error_code: 403 }, 409, /blocked the bot/],
      [{ ok: false, error_code: 401 }, 409, /Connect the bot again/],
      [{ ok: false, error_code: 429 }, 429, /slow down/],
      [{ ok: false, error_code: 400 }, 502, /refused/],
    ];
    for (const [answer, status, message] of failures) {
      app.telegram.handler = () => answer;
      const res = await as(first, 'POST', `/${conv.id}/reply`, { content: 'Hello' });
      assert.strictEqual(res.status, status);
      assert.match(res.body.error, message);
    }
    app.telegram.handler = () => ({ ok: true, result: {} });
    assert.deepStrictEqual(await said(conv.id), before);
    assert.strictEqual((await telegramConversation()).ai_paused_until, null, 'the AI keeps answering');
  });

  await t.test('Telegram: when Telegram does not answer, the reply is kept as unconfirmed and the AI stays quiet', async () => {
    const conv = await telegramConversation();
    app.telegram.handler = () => { throw new TypeError('fetch failed'); };
    const res = await as(first, 'POST', `/${conv.id}/reply`, { content: '20% off for you' });
    app.telegram.handler = () => ({ ok: true, result: {} });
    assert.strictEqual(res.status, 201);
    assert.match(res.body.data.warning, /may or may not have arrived/);
    assert.strictEqual(res.body.data.message.delivery, 'unconfirmed');
    assert.deepStrictEqual((await said(conv.id)).at(-1), ['owner', '20% off for you']);
    assert.notStrictEqual((await telegramConversation()).ai_paused_until, null);
    await as(first, 'PUT', `/${conv.id}/ai`, { paused: false });
  });

  await t.test('Telegram: a failed reply does not undo someone else\'s pause, nor leave a waiting customer', async () => {
    const conv = await telegramConversation();
    const pausedNow = async () => (await telegramConversation()).ai_paused_until !== null;
    app.telegram.handler = async () => {
      await as(first, 'PUT', `/${conv.id}/ai`, { paused: true }); // a colleague, meanwhile
      return { ok: false, error_code: 400 };
    };
    assert.strictEqual((await as(first, 'POST', `/${conv.id}/reply`, { content: 'x' })).status, 502);
    assert.ok(await pausedNow());

    app.telegram.handler = () => ({ ok: true, result: {} });
    await as(first, 'PUT', `/${conv.id}/ai`, { paused: false });
    app.telegram.handler = async () => {
      await telegram('Are you there?', 8); // held back by the pause
      return { ok: false, error_code: 400 };
    };
    assert.strictEqual((await as(first, 'POST', `/${conv.id}/reply`, { content: 'x' })).status, 502);
    assert.deepStrictEqual((await said(conv.id)).at(-1), ['user', 'Are you there?']);
    assert.ok(await pausedNow(), 'stays with the owner, who has to answer');
    app.telegram.handler = () => ({ ok: true, result: {} });
  });

  await t.test('turning the AI back on answers the question that was waiting', async () => {
    const conv = await telegramConversation();
    app.ai.handler = () => aiReply('Yes, how can I help?');
    assert.strictEqual((await as(first, 'PUT', `/${conv.id}/ai`, { paused: false })).status, 200);
    const { chat_id, text } = app.telegram.calls.at(-1).params;
    assert.deepStrictEqual({ chat_id, text }, { chat_id: '8', text: 'Yes, how can I help?' });
    assert.deepStrictEqual((await said(conv.id)).slice(-2), [['user', 'Are you there?'], ['assistant', 'Yes, how can I help?']]);
    assert.strictEqual(app.ai.calls.at(-1).body.contents.at(-1).parts[0].text, 'Are you there?');
    assert.strictEqual(app.ai.calls.at(-1).body.contents.filter((c) => c.parts[0].text === 'Are you there?').length, 1);

    const calls = app.ai.calls.length;
    await as(first, 'PUT', `/${conv.id}/ai`, { paused: false });
    assert.strictEqual(app.ai.calls.length, calls, 'nobody is waiting now');

    const { conversation_id: id } = await chat('Hello');
    await as(first, 'PUT', `/${id}/ai`, { paused: true });
    await chat('Waiting', id);
    app.ai.handler = () => new Response('{}', { status: 500 });
    await as(first, 'PUT', `/${id}/ai`, { paused: false });
    app.ai.handler = () => aiReply('AI answer');
    assert.deepStrictEqual((await said(id)).at(-1), ['user', 'Waiting'], 'no late notice when the AI fails');
  });

  await t.test('one business cannot reply in or pause another\'s conversation', async () => {
    const conv = await telegramConversation();
    const sent = app.telegram.calls.length;
    assert.strictEqual((await as(second, 'POST', `/${conv.id}/reply`, { content: 'x' })).status, 404);
    assert.strictEqual((await as(second, 'PUT', `/${conv.id}/ai`, { paused: true })).status, 404);
    assert.strictEqual((await request('POST', `/api/conversations/${conv.id}/reply`, { body: { content: 'x' } })).status, 401);
    assert.strictEqual(app.telegram.calls.length, sent);
  });

  await t.test('only real customer conversations can be answered', async () => {
    const own = (await as(first, 'POST', '', { title: 'notes' })).body.data;
    assert.strictEqual((await as(first, 'POST', `/${own.id}/reply`, { content: 'x' })).status, 409);
    const [old] = await db('conversations').insert({ business_id: first.business.id, channel: 'telegram', is_public: true, title: 'Saved before replies' }).returning('*');
    assert.match((await as(first, 'POST', `/${old.id}/reply`, { content: 'x' })).body.error, /a test/);
    const { conversation_id: id } = await chat('Hello');
    for (const content of ['', '   ', 5, undefined, 'x'.repeat(4001)]) {
      assert.strictEqual((await as(first, 'POST', `/${id}/reply`, { content })).status, 422);
    }
  });

  await t.test('the public page only shows web chats of that business', async () => {
    const { conversation_id: id } = await chat('Hello');
    const conv = await telegramConversation();
    const get = async (slug, cid) => (await request('GET', `/api/public/chat/${slug}/${cid}`)).status;
    assert.strictEqual(await get(first.business.slug, id), 200);
    assert.strictEqual(await get(second.business.slug, id), 404);
    assert.strictEqual(await get(first.business.slug, conv.id), 404);
    assert.strictEqual(await get(first.business.slug, 'abc'), 404);
  });

  await t.test('the inbox list has the last message and name of each conversation', async () => {
    const { data } = (await as(first, 'GET', '?channel=telegram')).body;
    const sara = data.find((c) => c.external_chat_id === '7');
    assert.strictEqual(sara.customer_name, 'Sara');
    assert.strictEqual(sara.last_message.content, 'Thank you');
    assert.strictEqual(sara.last_message.role, 'user');
  });
});
