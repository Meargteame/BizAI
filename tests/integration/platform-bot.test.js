/** The one bot of the platform, which every seller can connect their own Telegram account to. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

const TOKEN = `777000:${'p'.repeat(35)}`;
const ABEBA = { id: 500, first_name: 'Abeba', username: 'abeba_shop' };
const KEBEDE = { id: 600, first_name: 'Kebede' };
const SARA = { id: 7, first_name: 'Sara' };
const person = (from) => ({ id: from.id, type: 'private' });

test('One bot for all shops', async (t) => {
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '100', TELEGRAM_BOT_TOKEN: TOKEN,
  } });
  t.after(() => app.close());
  const { request, db } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const works = ({ method, token }) => ({ ok: true, result: method === 'getMe'
    ? { id: Number(token.split(':')[0]), username: token === TOKEN ? 'SellumiBot' : 'shop_bot', can_connect_to_business: true, can_manage_bots: true } : { message_id: 1 } });
  app.telegram.handler = works;
  app.ai.handler = () => aiReply('Yes, we have it.');

  const api = (method, route, who = first, body = undefined) => request(method, `/api/integrations/telegram${route}`, { token: who.token, body });
  let updateId = 1;
  const update = (body, secret = telegramSecretFor('platform', '777000')) => request('POST', '/api/integrations/telegram/platform-webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': secret }, body: { update_id: updateId++, ...body },
  });
  const say = async (text, from = ABEBA, chat = person(from)) => (await update({ message: { message_id: 1, from, chat, text } })).body;
  const press = (data, from = ABEBA) => update({ callback_query: { id: 'q', from, data, message: { message_id: 55, chat: person(from), text: 'The alert' } } });
  const connection = (user, id, changes = {}) => ({ id, user, user_chat_id: user.id, date: 1, rights: { can_reply: true }, is_enabled: true, ...changes });
  const connect = (...args) => update({ business_connection: connection(...args) });
  let messageId = 1000;
  const write = (connectionId, text, from = SARA, chat = person(from)) => update({ business_message: {
    message_id: messageId++, business_connection_id: connectionId, date: 1, chat, from, text,
  } });
  const calls = (method) => app.telegram.calls.filter((c) => c.method === method);
  const payload = async (route, who) => (await api('POST', route, who)).body.data.url.match(/^https:\/\/t\.me\/SellumiBot\?start=([\w-]{1,64})$/)[1];
  const chats = (who) => db('conversations').where({ business_id: who.business.id, channel: 'telegram_business' });
  const status = async (who = first) => (await api('GET', '/../status', who)).body.data.telegram;
  const until = async (what, check) => {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise((r) => { setTimeout(r, 50); });
    }
    throw new Error(`Never happened: ${what}`);
  };
  /** Opens a new link and presses "Connect". Resolves to what the bot says then. */
  const link = async (who, from) => {
    const { reply_markup } = await say(`/start ${await payload('/link', who)}`, from);
    const { callback_data } = reply_markup.inline_keyboard[0][0];
    assert.ok(callback_data.length <= 64);
    await press(callback_data, from);
    return calls('editMessageText').at(-1).params.text;
  };

  await t.test('only Telegram may use the address', async () => {
    assert.strictEqual((await update({ message: {} }, 'wrong')).status, 401);
    assert.strictEqual((await update({ message: {} }, telegramSecretFor(first.business.id, '777000'))).status, 401);
    assert.strictEqual((await update({ message: { text: 'x' } })).status, 200);
  });

  await t.test('registering tells Telegram the address', async () => {
    const { registerPlatformBot } = await import('#server/services/telegram.js');
    assert.deepStrictEqual(await registerPlatformBot(), { ok: true, code: 200, username: 'SellumiBot', secretary: true, canMakeBots: true });
    const { params } = calls('setWebhook').at(-1);
    assert.strictEqual(params.url, 'https://bizai.example/api/integrations/telegram/platform-webhook');
    assert.strictEqual(params.secret_token, telegramSecretFor('platform', '777000'));
    assert.ok(['business_message', 'managed_bot'].every((name) => params.allowed_updates.includes(name)));
  });

  await t.test('chats of someone who belongs to no shop are not stored', async () => {
    await connect(ABEBA, 'c-abeba');
    assert.match(calls('sendMessage').at(-1).params.text, /do not know which shop/);
    app.telegram.handler = (call) => (call.method === 'getBusinessConnection' ? { ok: true, result: connection(ABEBA, 'c-abeba') } : works(call));
    assert.strictEqual((await write('c-abeba', 'Secret')).status, 200);
    assert.strictEqual(await db('messages').where({ content: 'Secret' }).first(), undefined);
    assert.strictEqual((await db('telegram_accounts')).length, 0);
    assert.strictEqual(app.ai.calls.length, 0);
  });

  await t.test('a seller connects with a link and a button', async () => {
    const start = await payload('/link', first);
    const question = await say(`/start ${start}`);
    assert.match(question.text, /shop "first shop"\?.*Gemini/s);
    assert.strictEqual((await db('telegram_accounts')).length, 0, 'opening the link is not enough');
    await press('cancel');
    assert.strictEqual((await db('telegram_accounts')).length, 0);

    assert.match(await link(first, ABEBA), /Connected to "first shop".*Chat Automation.*@SellumiBot/s);
    const { accounts, alerts, shared_bot } = await status();
    assert.deepStrictEqual({ ...accounts[0], id: 0 }, { id: 0, name: 'Abeba', username: 'abeba_shop', approved: true, enabled: false, can_reply: false, added: false, shared: true });
    assert.deepStrictEqual([alerts, shared_bot], [true, 'SellumiBot']);
    assert.deepStrictEqual((await status(second)).accounts, []);
  });

  await t.test('a bot that was added before the link is recognised with the first message', async () => {
    await write('c-abeba', 'Do you have shoes?');
    app.telegram.handler = works;
    const conv = await until('draft', () => chats(first).whereNotNull('ai_draft').first());
    assert.strictEqual(conv.ai_draft, 'Yes, we have it.');
    assert.deepStrictEqual((await status()).accounts.map((a) => [a.added, a.enabled, a.can_reply]), [[true, true, true]]);
  });

  await t.test('the draft is approved in Telegram and sent with the shared bot', async () => {
    const conv = await chats(first).first();
    const alert = await until('alert', () => calls('sendMessage').find((c) => c.params.text.includes('Draft answer')));
    assert.deepStrictEqual([alert.token, alert.params.chat_id], [TOKEN, '500']);
    const count = calls('sendMessage').length;
    await press(`send:${conv.ai_draft_for}`, KEBEDE);
    assert.strictEqual(calls('sendMessage').length, count, 'nobody else may');
    assert.match(calls('answerCallbackQuery').at(-1).params.text, /does not work/);
    await press(`send:${conv.ai_draft_for}`);
    const sent = calls('sendMessage').at(-1);
    assert.deepStrictEqual([sent.token, sent.params], [TOKEN, { chat_id: '7', text: 'Yes, we have it.', business_connection_id: 'c-abeba' }]);
  });

  await t.test('two shops with the same customer stay apart', async () => {
    assert.match(await link(second, KEBEDE), /second shop/);
    await connect(KEBEDE, 'c-kebede');
    assert.match(calls('sendMessage').at(-1).params.text, /All set/);
    await write('c-kebede', 'Only for Kebede');
    const mine = await until('chat', () => chats(second).first());
    const texts = (id) => db('messages').where({ conversation_id: id }).pluck('content');
    assert.ok((await texts(mine.id)).includes('Only for Kebede'));
    assert.ok(!(await texts((await chats(first).first()).id)).includes('Only for Kebede'));
    assert.strictEqual((await chats(first)).length, 1);
    assert.deepStrictEqual((await status(second)).accounts.map((a) => a.name), ['Kebede']);
    // The account in an update decides, whoever wrote it
    await update({ deleted_business_messages: { business_connection_id: 'c-abeba', chat: person(SARA), message_ids: [messageId - 1] } });
    assert.ok((await texts(mine.id)).includes('Only for Kebede'));
  });

  await t.test("a stranger's link cannot take over a connected account", async () => {
    const start = await payload('/link', second);
    assert.match((await say(`/start ${start}`)).text, /already connected/);
    await press(start.replace('connect_', 'connect:'));
    assert.match(calls('editMessageText').at(-1).params.text, /already connected/);
    assert.strictEqual((await db('telegram_accounts').where({ user_id: '500' }).first()).business_id, first.business.id);
  });

  await t.test('links that are wrong, old or meant for something else do nothing', async () => {
    const start = await payload('/link', first);
    const alerts = await payload('/alerts', first);
    const id = (await payload('/link', second)).slice(8, 30);
    const HANA = { id: 900, first_name: 'Hana' };
    for (const bad of [`${start}z`, `connect_${id}${start.slice(30)}`, start.replace('connect', 'alerts'), alerts.replace('alerts', 'connect'), 'connect_x']) {
      assert.match((await say(`/start ${bad}`, HANA)).text, /does not work any more/, bad);
    }
    await press(`connect:${start.slice(8)}z`, HANA);
    assert.match(calls('editMessageText').at(-1).params.text, /does not work any more/);
    assert.strictEqual((await update({ message: { message_id: 1, from: HANA, chat: { id: -5, type: 'group' }, text: `/start ${start}` } })).text, '', 'never in a group');
    const now = Date.now;
    Date.now = () => now() + 17 * 60000;
    try { assert.match((await say(`/start ${start}`, HANA)).text, /does not work any more/); } finally { Date.now = now; }
    assert.strictEqual(await db('telegram_accounts').where({ user_id: '900' }).first(), undefined);
  });

  await t.test('alerts can go to the owner without sharing chats', async () => {
    await api('DELETE', '/alerts');
    assert.strictEqual((await status()).alerts, false);
    assert.match((await say(`/start ${await payload('/alerts', first)}`)).text, /^Done!/);
    assert.strictEqual((await status()).alerts, true);
  });

  await t.test('a shop can have its own bot besides, but not the shared one', async () => {
    const refused = await api('POST', '/connection', first, { token: TOKEN });
    assert.deepStrictEqual([refused.status, /all shops share/.test(refused.body.error)], [422, true]);
    assert.strictEqual((await api('POST', '/connection', first, { token: `11111:${'a'.repeat(35)}` })).status, 201);
    await api('DELETE', '/connection');
    const { accounts, alerts } = await status();
    assert.deepStrictEqual([accounts.length, alerts], [1, true], 'the shared bot is not affected');
  });

  await t.test('the same update number from both bots is not a repetition', async () => {
    const event = { channel: 'telegram', scope: first.business.id, eventId: updateId, businessId: first.business.id };
    const { claimEvent } = await import('#server/lib/webhookAuth.js');
    assert.strictEqual(await claimEvent(event), 'claimed');
    await write('c-abeba', 'Not a repetition');
    assert.ok(await db('messages').where({ content: 'Not a repetition' }).first());
  });

  await t.test('stopping works in the dashboard and in Telegram', async () => {
    const [account] = (await status()).accounts;
    assert.strictEqual((await api('PUT', `/accounts/${account.id}`, first, { approved: false })).status, 200);
    await write('c-abeba', 'After stop');
    assert.strictEqual(await db('messages').where({ content: 'After stop' }).first(), undefined);
    assert.strictEqual((await api('DELETE', `/accounts/${account.id}`, second)).status, 404);
    assert.strictEqual((await api('DELETE', '/accounts/nonsense')).status, 404);
    assert.strictEqual((await api('DELETE', `/accounts/${account.id}`)).status, 200);
    assert.deepStrictEqual((await status()).accounts, []);
    assert.strictEqual((await chats(first)).length, 1, 'the chats stay');

    assert.match((await say('/stop', KEBEDE)).text, /^Done/);
    assert.deepStrictEqual(await (async () => { const s = await status(second); return [s.accounts, s.alerts]; })(), [[], false]);
    assert.match((await say('/stop', KEBEDE)).text, /Nothing is connected/);
    assert.match(await link(first, KEBEDE), /first shop/, 'now it may join another shop');
  });

  await t.test('someone who is removed gets no more alerts, and a second person does not get them', async () => {
    await api('DELETE', '/alerts');
    for (const { id } of (await status()).accounts) await api('DELETE', `/accounts/${id}`);
    assert.match((await say(`/start ${await payload('/link', first)}`)).text, /also write to you here/);
    await link(first, ABEBA);
    const HELPER = { id: 800, first_name: 'Helper' };
    assert.doesNotMatch((await say(`/start ${await payload('/link', first)}`, HELPER)).text, /also write to you here/);
    await link(first, HELPER);
    const shop = () => db('businesses').where({ id: first.business.id }).first();
    assert.strictEqual((await shop()).owner_chat_id, '500');
    const { accounts } = await status();
    await api('DELETE', `/accounts/${accounts.find((a) => a.name === 'Abeba').id}`);
    assert.strictEqual((await shop()).owner_chat_id, null);
    await api('DELETE', `/accounts/${accounts.find((a) => a.name === 'Helper').id}`);
  });

  await t.test('an invented button is answered, not repeated', async () => {
    for (const data of [`send:${'-'.repeat(36)}`, 'send:x', 'connect:', '']) assert.strictEqual((await press(data)).status, 200, data);
  });

  await t.test('when Telegram does not answer, the message comes again later', async () => {
    await link(first, ABEBA); // the bot is added already, so the first message leads to the account
    app.telegram.handler = (call) => (call.method === 'getBusinessConnection' ? { ok: false, error_code: 429 } : works(call));
    assert.strictEqual((await write('c-new', 'Do not lose me')).status, 503);
    app.telegram.handler = (call) => (call.method === 'getBusinessConnection' ? { ok: true, result: connection(ABEBA, 'c-new') } : works(call));
    assert.strictEqual((await write('c-new', 'Do not lose me')).status, 200);
    app.telegram.handler = works;
    assert.ok(await db('messages').where({ content: 'Do not lose me' }).first());
  });

  await t.test("moving from the shop's own bot to the shared one works in any order", async () => {
    await api('POST', '/connection', first, { token: `11111:${'a'.repeat(35)}` });
    const fromOldBot = (changes) => request('POST', `/api/integrations/telegram/webhook?business_id=${first.business.id}&bot_id=11111`, {
      headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(first.business.id, '11111') },
      body: { update_id: updateId++, business_connection: connection(ABEBA, 'c-old', changes) },
    });
    const mine = () => db('telegram_accounts').where({ user_id: '500' }).select('bot_id', 'connection_id', 'is_enabled');
    for (const oldBotFirst of [true, false]) {
      await db('telegram_accounts').where({ user_id: '500' }).del();
      await fromOldBot({});
      assert.deepStrictEqual(await mine(), [{ bot_id: '11111', connection_id: 'c-old', is_enabled: true }]);
      await link(first, ABEBA);
      if (oldBotFirst) await fromOldBot({ is_enabled: false });
      await connect(ABEBA, 'c-moved');
      if (!oldBotFirst) await fromOldBot({ is_enabled: false });
      assert.deepStrictEqual(await mine(), [{ bot_id: '777000', connection_id: 'c-moved', is_enabled: true }]);
    }
  });

  await t.test('a shop that once connected the shared bot as its own cannot switch it off', async () => {
    await db('channel_connections').where({ business_id: first.business.id, channel: 'telegram' }).update({ external_id: '777000' });
    const count = calls('deleteWebhook').length;
    assert.strictEqual((await api('DELETE', '/connection')).status, 200);
    assert.strictEqual(calls('deleteWebhook').length, count);
    assert.strictEqual((await status()).accounts.length, 1);
  });

  await t.test("a seller makes a bot for the shop without seeing a token", async () => {
    const owner = await app.createOwner('coffee');
    const BIRUK = { id: 1000, first_name: 'Biruk' };
    const NEW_BOT = { id: 22222, is_bot: true, first_name: 'Coffee', username: 'coffee_shop_bot' };
    let token = `22222:${'n'.repeat(35)}`;
    const made = (user = BIRUK) => update({ managed_bot: { user, bot: NEW_BOT } });
    const told = () => calls('sendMessage').at(-1).params;
    const answers = (more = {}) => { app.telegram.handler = (call) => more[call.method] || (call.method === 'getManagedBotToken' ? { ok: true, result: token } : works(call)); };
    answers();
    const connected = () => db('channel_connections').where({ external_id: '22222' }).first();

    await made();
    assert.match(told().text, /not connected to a shop.*already have a bot/s, 'nobody asked for this bot');
    assert.strictEqual(await connected(), undefined);

    const { body } = await api('POST', '/link', owner, { for: 'newbot' });
    const question = await say(`/start ${body.data.url.split('start=')[1]}`, BIRUK);
    assert.match(question.text, /shop "coffee shop"/);
    assert.strictEqual((await db('telegram_bot_requests')).length, 0, 'opening the link is not enough');
    const { callback_data } = question.reply_markup.inline_keyboard[0][0];
    assert.ok(callback_data.length <= 64);
    await press(callback_data, BIRUK);
    const offer = calls('editMessageText').at(-1).params;
    assert.strictEqual(offer.reply_markup.inline_keyboard[0][0].url, 'https://t.me/newbot/SellumiBot/coffee_shop_bot?name=coffee%20shop');

    answers({ getManagedBotToken: { ok: false, error_code: 429 } });
    assert.strictEqual((await made()).status, 503, 'Telegram sends it again');
    answers({ setWebhook: { ok: false, error_code: 500 } });
    assert.strictEqual((await made()).status, 503);
    assert.strictEqual(await connected(), undefined);
    answers();
    await made(ABEBA); // somebody else's bot is not for this shop
    assert.strictEqual(await connected(), undefined);

    assert.strictEqual((await made()).status, 200);
    assert.strictEqual((await connected()).business_id, owner.business.id);
    assert.deepStrictEqual([told().chat_id, /@coffee_shop_bot is ready.*t\.me\/coffee_shop_bot/s.test(told().text)], [1000, true]);
    assert.ok(calls('setMyDescription').at(-1).token.startsWith('22222:'));
    assert.ok(!JSON.stringify(await status(owner)).includes('nnnnn'));
    assert.strictEqual((await db('telegram_bot_requests')).length, 0);

    const count = calls('sendMessage').length;
    await made();
    assert.ok(await connected());
    assert.strictEqual(calls('sendMessage').length, count, 'a repeated update changes nothing');

    // An attempt that was cut short after connecting is finished the next time
    await db('telegram_bot_requests').insert({ user_id: '1000', business_id: owner.business.id });
    await made();
    assert.match(told().text, /is ready/);
    assert.strictEqual((await db('telegram_bot_requests')).length, 0);

    // A new token in @BotFather locks everybody out, also this shop
    token = `22222:${'m'.repeat(35)}`;
    await made();
    assert.strictEqual(await connected(), undefined);
    assert.match(told().text, /token of @coffee_shop_bot has changed/);
    app.telegram.handler = works;
  });

  await t.test('suggested usernames are valid for every shop name', async () => {
    const owner = await app.createOwner('names');
    for (const slug of ['a', '7-eleven', 'very-long-shop-name-in-addis-ababa', 'a--b-', '123']) {
      await db('businesses').where({ id: owner.business.id }).update({ slug, name: `${'x'.repeat(63)}🎉` }); // the emoji is cut in half
      const { body } = await api('POST', '/link', owner, { for: 'newbot' });
      await press((await say(`/start ${body.data.url.split('start=')[1]}`, SARA)).reply_markup.inline_keyboard[0][0].callback_data, SARA);
      const { url } = calls('editMessageText').at(-1).params.reply_markup.inline_keyboard[0][0];
      assert.match(new URL(url).pathname, /^\/newbot\/SellumiBot\/(?=.{5,32}$)[a-z][a-z0-9]*(_[a-z0-9]+)*_bot$/, slug);
    }
  });

  await t.test('people who write to the bot itself are told what it is', async () => {
    assert.match((await say('Hello', SARA)).text, /I help shops/);
    assert.match((await say('/start', SARA)).text, /bizai\.example/);
    assert.strictEqual(await db('messages').where({ content: 'Hello' }).first(), undefined);
  });
});
