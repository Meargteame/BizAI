/** The seller's own Telegram account, drafts and alerts to the owner. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

const BOT = 123456;
const TOKEN = `${BOT}:${'a'.repeat(35)}`;
const SELLER = { id: 500, first_name: 'Abeba', username: 'abeba_shop' };
const SARA = { id: 7, first_name: 'Sara' };

test("Answering in the seller's own Telegram account", async (t) => {
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '150', LLM_TIMEOUT_MS: '2000',
  } });
  t.after(() => app.close());
  const { request, db } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const owner = await app.createOwner('owner');
  const other = await app.createOwner('other');
  const businessId = owner.business.id;

  const works = ({ method }) => ({ ok: true, result: method === 'getMe' ? { id: BOT, username: 'shop_bot' } : { message_id: 1 } });
  app.telegram.handler = works;
  app.ai.handler = () => aiReply('It is 4500 birr.');

  const api = (method, route, body, who = owner) => request(method, `/api${route}`, { token: who.token, body });
  let updateId = 1;
  const update = (body) => request('POST', `/api/integrations/telegram/webhook?business_id=${businessId}&bot_id=${BOT}`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(businessId, String(BOT)) }, body: { update_id: updateId++, ...body },
  });
  const connection = (changes = {}) => update({ business_connection: {
    id: 'conn-1', user: SELLER, user_chat_id: SELLER.id, date: 1, rights: { can_reply: true }, is_enabled: true, ...changes,
  } });
  let messageId = 1000;
  const write = (text, { from = SARA, chat = { id: SARA.id, type: 'private' }, ...more } = {}) => update({ business_message: {
    message_id: messageId++, business_connection_id: 'conn-1', date: 1, chat, from, text, ...more,
  } });
  const conversation = () => db('conversations').where({ business_id: businessId, channel: 'telegram_business' }).orderBy('created_at').first();
  const open = async () => (await api('GET', `/conversations/${(await conversation()).id}`)).body.data;
  const said = async () => (await open()).messages.map((m) => [m.role, m.content]);
  const sent = () => app.telegram.calls.filter((c) => c.method === 'sendMessage' && c.params.business_connection_id).map((c) => c.params.text);
  const alerts = () => app.telegram.calls.filter((c) => c.method === 'sendMessage' && c.params.chat_id === String(SELLER.id)).map((c) => c.params);
  const until = async (what, check) => {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise((r) => { setTimeout(r, 50); });
    }
    throw new Error(`Never happened: ${what}`);
  };
  const settled = () => new Promise((r) => { setTimeout(r, 500); }); // to be sure that nothing happens
  const draft = (text) => until(`draft ${text}`, async () => { const c = await open(); return c.ai_draft?.includes(text) && c; });
  const accounts = async () => (await api('GET', '/integrations/status')).body.data.telegram.accounts;

  await api('POST', '/products', { name: 'Habesha Kemis', price: 4500 });
  await api('POST', '/integrations/telegram/connection', { token: TOKEN });

  await t.test('nothing is read before the owner allows it', async () => {
    assert.strictEqual((await connection()).status, 200);
    const [account] = await accounts();
    assert.deepStrictEqual({ ...account, id: null }, { id: null, name: 'Abeba', username: 'abeba_shop', approved: false, enabled: true, can_reply: true, added: true, shared: false });
    assert.strictEqual((await write('Hello, how much?')).status, 200);
    await settled();
    assert.strictEqual(await conversation(), undefined);
    assert.strictEqual(app.ai.calls.length, 0);

    const allow = (body, who) => api('PUT', `/integrations/telegram/accounts/${account.id}`, body, who);
    assert.strictEqual((await allow({ approved: true })).status, 422, 'needs a clear yes');
    assert.strictEqual((await allow({ approved: true, consent: true }, other)).status, 404);
    assert.strictEqual((await allow({ approved: true, consent: true })).status, 200);
    assert.strictEqual((await accounts())[0].approved, true);
  });

  await t.test('several quick messages get one draft, and nothing is sent', async () => {
    for (const text of ['ሰላም', 'የሐበሻ ቀሚስ', 'ስንት ነው?']) await write(text);
    const conv = await draft('4500');
    assert.strictEqual(app.ai.calls.length, 1);
    assert.deepStrictEqual(app.ai.calls[0].body.contents.map((c) => c.parts[0].text), ['ሰላም', 'የሐበሻ ቀሚስ', 'ስንት ነው?']);
    assert.deepStrictEqual([conv.drafts_only, conv.ai_paused_until, conv.reply_problem, conv.customer.name], [true, null, null, 'Sara']);
    assert.strictEqual((await api('GET', '/analytics/waiting')).body.data.waiting, 1);
    assert.deepStrictEqual(sent(), []);
  });

  await t.test('the owner sends it, once, in their own name', async () => {
    const conv = await open();
    const approve = () => api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for });
    assert.strictEqual((await api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for }, other)).status, 404);
    const results = await Promise.all([approve(), approve()]);
    assert.deepStrictEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.deepStrictEqual(app.telegram.calls.at(-1).params, { chat_id: '7', text: 'It is 4500 birr.', business_connection_id: 'conn-1' });
    assert.strictEqual(sent().length, 1);
    assert.deepStrictEqual((await said()).at(-1), ['assistant', 'It is 4500 birr.']);
    assert.strictEqual((await open()).ai_draft, null);
  });

  await t.test('our own answer coming back from Telegram, bots and groups are ignored', async () => {
    const before = await said();
    await write('It is 4500 birr.', { from: SELLER, sender_business_bot: { id: BOT, is_bot: true } });
    await write('Buy followers', { from: { id: 9, is_bot: true, first_name: 'Spam' }, chat: { id: 9, type: 'private' } });
    await write('Hi all', { chat: { id: -5, type: 'group' } });
    await settled();
    assert.deepStrictEqual(await said(), before);
    assert.strictEqual((await db('conversations').where({ channel: 'telegram_business' })).length, 1);
  });

  await t.test('a changed draft is stored as written by the owner, and the next one still comes', async () => {
    await write('Do you have it in red?');
    const conv = await draft('4500');
    await api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for, content: 'Only in white, dear.' });
    assert.deepStrictEqual((await said()).at(-1), ['owner', 'Only in white, dear.']);
    assert.strictEqual((await open()).ai_paused_until, null);
  });

  await t.test('a draft for an older message cannot be sent any more', async () => {
    await write('And shoes?');
    const old = await draft('4500');
    app.ai.handler = () => aiReply('New draft.');
    await write('Never mind, only the dress');
    const late = await api('POST', `/conversations/${old.id}/draft`, { message_id: old.ai_draft_for });
    assert.strictEqual(late.status, 409);
    assert.match(late.body.error, /out of date/);
    await draft('New draft.');
  });

  await t.test('what the owner writes in Telegram replaces the draft; other private chats stay private', async () => {
    await write('I am the owner answering', { from: SELLER });
    assert.deepStrictEqual((await said()).at(-1), ['owner', 'I am the owner answering']);
    assert.strictEqual((await conversation()).ai_draft_for, null);
    await write('Hi mum', { from: SELLER, chat: { id: 77, type: 'private' } });
    assert.strictEqual((await db('conversations').where({ channel: 'telegram_business' })).length, 1);
    assert.strictEqual(await db('messages').where({ content: 'Hi mum' }).first(), undefined);
  });

  await t.test('edits and deletions in Telegram count here too', async () => {
    const id = messageId;
    app.ai.handler = ({ body }) => aiReply(`About: ${body.contents.at(-1).parts[0].text}`);
    await write('I want two');
    await draft('About: I want two');
    const same = { message_id: id, business_connection_id: 'conn-1', chat: { id: SARA.id, type: 'private' }, from: SARA };
    await update({ edited_business_message: { ...same, text: 'I want three' } });
    await draft('About: I want three');
    await update({ deleted_business_messages: { business_connection_id: 'conn-1', chat: { id: SARA.id }, message_ids: [id] } });
    assert.ok(!(await said()).some(([, text]) => text.startsWith('I want')));
    assert.strictEqual((await conversation()).ai_draft_for, null);
  });

  await t.test('only a link from the dashboard turns on alerts', async () => {
    const { url } = (await api('POST', '/integrations/telegram/alerts')).body.data;
    const [, code] = url.match(/^https:\/\/t\.me\/shop_bot\?start=(alerts_[0-9a-z]+_[0-9a-f]{32})$/);
    const start = async (payload, from = SELLER, chat = { id: from.id, type: 'private' }) =>
      (await update({ message: { message_id: 1, chat, from, text: `/start ${payload}` } })).body.text;
    const on = async () => (await api('GET', '/integrations/status')).body.data.telegram.alerts;
    assert.match(await start('alerts_zzzzz_00000000000000000000000000000000'), /does not work any more/);
    assert.match(await start(code.replace(/_[0-9a-z]+_/, '_zzzzzz_')), /does not work any more/, 'the time is part of the signature');
    assert.match(await start(code, SELLER, { id: -5, type: 'group' }), /does not work any more/);
    assert.strictEqual(await on(), false);
    assert.match(await start(code), /^Done!/);
    assert.strictEqual(await on(), true);
    assert.match(await start('bizChat7'), /bizai\.example\/conversations/);
    assert.match(await start(''), /^Welcome/);
  });

  const press = (action, from = SELLER) => update({ callback_query: {
    id: 'q', from, data: action, message: { message_id: 55, chat: { id: SELLER.id }, text: 'The alert' },
  } });

  await t.test('the owner approves a draft with one tap in Telegram', async () => {
    app.ai.handler = () => aiReply('Yes, 4500 birr.');
    await write('Is it still available?');
    const conv = await draft('Yes, 4500');
    const alert = await until('alert', () => alerts().find((a) => a.text.includes('Yes, 4500 birr.')));
    assert.match(alert.text, /^Sara \(your Telegram\):\nIs it still available\?/);
    const [[send, skip], [edit]] = alert.reply_markup.inline_keyboard;
    assert.deepStrictEqual([send.callback_data, skip.callback_data], [`send:${conv.ai_draft_for}`, `skip:${conv.ai_draft_for}`]);
    assert.strictEqual(edit.url, `https://bizai.example/conversations?chat=${conv.id}`);

    const count = sent().length;
    await press(send.callback_data, SARA); // nobody else may
    assert.strictEqual(sent().length, count);
    await press(send.callback_data);
    assert.strictEqual(sent().length, count + 1);
    assert.deepStrictEqual(app.telegram.calls.at(-1).params, { chat_id: SELLER.id, message_id: 55, text: 'The alert\n\n✓ Sent' });
    await press(send.callback_data);
    assert.strictEqual(sent().length, count + 1, 'a second tap sends nothing');
    assert.strictEqual(app.telegram.calls.at(-1).params.show_alert, true);
    assert.deepStrictEqual((await said()).at(-1), ['assistant', 'Yes, 4500 birr.']);
  });

  await t.test('skipping keeps the customer in the list of people who wait', async () => {
    await write('And tomorrow?');
    const conv = await draft('4500');
    await press(`skip:${conv.ai_draft_for}`);
    assert.strictEqual((await open()).ai_draft, null);
    assert.strictEqual((await api('GET', '/analytics/waiting')).body.data.waiting, 1);
  });

  await t.test('a wrong price stays a draft, with a warning', async () => {
    app.ai.handler = () => aiReply('For you 3000 birr!');
    await write('Give me a good price');
    const conv = await draft('3000');
    assert.deepStrictEqual(conv.ai_draft_warnings, ['3000 birr']);
    await until('warning', () => alerts().at(-1).text.includes('Check first: 3000 birr is not in your price list'));
    assert.ok(!sent().some((text) => text.includes('3000')));
  });

  await t.test('when Telegram refuses, the draft is kept', async () => {
    const conv = await open();
    app.telegram.handler = (call) => (call.params.business_connection_id ? { ok: false, error_code: 400 } : works(call));
    const res = await api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for, content: 'It is 4500 birr.' });
    app.telegram.handler = works;
    assert.strictEqual(res.status, 409);
    assert.match(res.body.error, /within 24 hours/);
    assert.strictEqual((await open()).ai_draft, 'For you 3000 birr!');
  });

  await t.test('a draft with a price that has changed since is not sent', async () => {
    const product = await db('products').where({ business_id: businessId }).first();
    app.ai.handler = () => aiReply('The Habesha Kemis is 4500 birr.');
    await write('How much was it again?');
    const conv = await draft('Kemis is 4500');
    const count = sent().length;
    const approve = (content) => api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for, content });
    await db('products').where({ id: product.id }).update({ price: 4800 });
    const res = await approve();
    assert.strictEqual(res.status, 409);
    assert.match(res.body.error, /prices in this draft have changed: 4500 birr\./);
    await press(`send:${conv.ai_draft_for}`);
    assert.match(app.telegram.calls.at(-1).params.text, /prices in this draft have changed/);
    assert.strictEqual(sent().length, count);
    assert.strictEqual((await open()).ai_draft, 'The Habesha Kemis is 4500 birr.');
    assert.strictEqual((await approve('The Habesha Kemis is 4800 birr.')).status, 201);
    await db('products').where({ id: product.id }).update({ price: 4500 });
  });

  await t.test('a draft with a warning the owner has seen can be sent as it is', async () => {
    app.ai.handler = () => aiReply('For you 3100 birr!');
    await write('And for a friend?');
    const conv = await draft('3100');
    assert.strictEqual((await api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for })).status, 201);
    assert.strictEqual(sent().at(-1), 'For you 3100 birr!');
  });

  await t.test('a draft that was delivered but not stored is not sent again', async () => {
    app.ai.handler = () => aiReply('Yes, we wrap gifts.');
    await write('Do you wrap gifts?');
    const conv = await draft('wrap gifts');
    const count = sent().length;
    await db.raw("alter table messages add constraint no_answers check (role <> 'assistant') not valid");
    try {
      assert.strictEqual((await press(`send:${conv.ai_draft_for}`)).status, 500);
      assert.strictEqual(sent().length, count + 1);
    } finally {
      await db.raw('alter table messages drop constraint no_answers');
    }
    await press(`send:${conv.ai_draft_for}`); // Telegram repeats it after an error
    assert.strictEqual(sent().length, count + 1);
    assert.strictEqual((await open()).ai_draft, null);
  });

  await t.test('when the AI fails, the customer hears nothing in the seller\'s name, and the owner is told', async () => {
    app.ai.handler = () => new Response('{}', { status: 500 });
    const [before, count] = [sent().length, alerts().length];
    await write('Hello??');
    await until('alert', () => alerts().length > count);
    assert.match(alerts().at(-1).text, /^🔔 Sara \(your Telegram\) needs you:\nHello\?\?\n\nThe AI could not answer/);
    await write('Anyone?');
    await settled();
    assert.strictEqual(alerts().length, count + 1, 'one alert, not one for every message');
    assert.strictEqual(sent().length, before);
    assert.deepStrictEqual((await said()).at(-1), ['user', 'Anyone?']);
  });

  await t.test('without drafts the AI answers by itself, until the owner steps in', async () => {
    assert.strictEqual((await api('PUT', '/business', { ai_draft_channels: ['sms'] })).status, 422);
    assert.strictEqual((await api('PUT', '/business', { ai_draft_channels: [] })).status, 200);
    app.ai.handler = () => aiReply('Yes, we are open.');
    await write('Are you open?');
    await until('answer', () => sent().at(-1) === 'Yes, we are open.');
    await until('stored', async () => (await said()).at(-1)[0] === 'assistant');

    await write('I will take over', { from: SELLER });
    const calls = app.ai.calls.length;
    await write('Thanks');
    await settled();
    assert.strictEqual(app.ai.calls.length, calls);
    assert.ok(new Date((await open()).ai_paused_until) > new Date());
  });

  await t.test('on the chat page, a draft looks like a person answering later', async () => {
    await api('PUT', '/business', { ai_draft_channels: ['web_widget', 'telegram_business'] });
    app.ai.handler = () => aiReply('Come by at any time.');
    const page = `/public/chat/${owner.business.slug}`;
    const { data } = (await api('POST', page, { message: 'Can I visit?' })).body;
    assert.deepStrictEqual([data.reply, data.ai_status, data.capture_lead], [null, 'paused', true]);
    assert.ok(!JSON.stringify(data).includes('Come by'));
    const conv = (await api('GET', `/conversations/${data.conversation_id}`)).body.data;
    assert.strictEqual(conv.ai_draft, 'Come by at any time.');
    assert.ok(!JSON.stringify((await request('GET', `/api${page}/${conv.id}`)).body).includes('Come by'));
    await api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for });
    assert.strictEqual((await request('GET', `/api${page}/${conv.id}`)).body.data.messages.at(-1).content, 'Come by at any time.');
    await api('DELETE', `/conversations/${conv.id}/draft`); // nothing left to skip is fine
  });

  await t.test('a connection Sellumi.ai has not heard of is looked up, and still needs approval', async () => {
    app.telegram.handler = (call) => (call.method === 'getBusinessConnection'
      ? { ok: true, result: { id: 'conn-2', user: { id: 600, first_name: 'Employee' }, user_chat_id: 600, rights: { can_reply: true }, is_enabled: true } } : works(call));
    await write('Hi', { business_connection_id: 'conn-2', from: { id: 8, first_name: 'Hana' }, chat: { id: 8, type: 'private' } });
    app.telegram.handler = works;
    assert.deepStrictEqual((await accounts()).map((a) => [a.name, a.approved]), [['Abeba', true], ['Employee', false]]);
    assert.strictEqual(await db('messages').where({ content: 'Hi' }).first(), undefined);
  });

  await t.test('stopping takes effect at once, in Telegram or here', async () => {
    const problem = async () => (await open()).reply_problem;
    await connection({ rights: {} });
    assert.match(await problem(), /may read this chat but not answer/);
    await connection({ is_enabled: false });
    assert.match(await problem(), /was removed from this Telegram account/);
    await connection();
    assert.strictEqual(await problem(), null, 'the same person need not be allowed again');

    const [account] = await accounts();
    await api('PUT', `/integrations/telegram/accounts/${account.id}`, { approved: false });
    assert.match(await problem(), /You stopped Sellumi.ai/);
    const before = (await said()).length;
    await write('Still there?');
    assert.strictEqual((await said()).length, before);
  });

  await t.test('disconnecting the bot forgets the accounts, but not the chats', async () => {
    await api('DELETE', '/integrations/telegram/connection');
    assert.strictEqual((await db('telegram_accounts')).length, 0);
    assert.strictEqual((await db('businesses').where({ id: businessId }).first()).owner_chat_id, null);
    assert.ok((await said()).length > 3);
    assert.strictEqual((await write('Hello?')).status, 401);
  });
});
