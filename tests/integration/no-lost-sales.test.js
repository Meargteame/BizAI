/** The owner hears of every customer who waits, can answer in Telegram, and the AI knows what "this" is. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp, aiAsks, aiReply } from '../helpers/testApp.js';

const SHARED = `777000:${'p'.repeat(35)}`;
const TOKEN = `888000:${'s'.repeat(35)}`;
const SARA = { id: 7, first_name: 'Sara' };
const OWNER = { id: 500, first_name: 'Abeba' };

test('No sale gets lost', async (t) => {
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '20', TELEGRAM_BOT_TOKEN: SHARED,
  } });
  t.after(() => app.close());
  const { request, db, telegram, ai } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const shop = await app.createOwner('shop');
  const other = await app.createOwner('other');
  const businessId = shop.business.id;
  let sentId = 9000;
  const works = ({ method, token }) => ({ ok: true, result: method === 'getMe' ? { id: Number(token.split(':')[0]), username: 'shop_bot' }
    : method === 'getFile' ? { file_path: 'photos/1.jpg', file_size: 204 } : { message_id: sentId++ } });
  telegram.handler = works;
  ai.handler = () => aiReply('Yes, we have it.');
  const api = (method, route, body, who = shop) => request(method, `/api${route}`, { token: who.token, body });
  const until = async (what, check) => {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise((r) => { setTimeout(r, 30); });
    }
    throw new Error(`Never happened: ${what}`);
  };
  const settle = () => new Promise((r) => { setTimeout(r, 250); }); // for what must not happen
  let updateId = 1;
  const send = (body, id = updateId++) => request('POST', `/api/integrations/telegram/webhook?business_id=${businessId}&bot_id=888000`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(businessId, '888000') }, body: { update_id: id, ...body },
  });
  const sendShared = (body, id = updateId++) => request('POST', '/api/integrations/telegram/platform-webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor('platform', '777000') }, body: { update_id: id, ...body },
  });
  const message = (text, from = SARA, more = {}) => ({ message: { message_id: updateId, from, chat: { id: from.id, type: 'private' }, ...(text !== null && { text }), ...more } });
  const say = (text, more) => send(message(text, SARA, more));
  const press = (sender, data, from = OWNER) => sender({ callback_query: { id: 'q', from, data, message: { message_id: 1, chat: { id: from.id, type: 'private' }, text: 'x' } } });
  const toOwner = () => telegram.calls.filter((c) => c.params.chat_id === String(OWNER.id));
  const lastPrompt = () => ai.calls.at(-1).body.contents.at(-1).parts[0].text;
  const chat = () => db('conversations').where({ business_id: businessId, channel: 'telegram' }).first();
  const alertsTo = (bot) => db('businesses').where({ id: businessId }).update({ owner_chat_id: String(OWNER.id), owner_bot_id: bot });
  /** Waits for a message to the owner that matches, and forgets the ones before. */
  const alert = async (pattern) => {
    const found = await until(`the owner got ${pattern}`, () => toOwner().find((c) => pattern.test(c.params.text || c.params.caption || '')));
    const { message_id } = await until('the alert was remembered', () => db('owner_alerts').orderBy('created_at', 'desc').orderBy('message_id', 'desc').first());
    telegram.calls.length = 0;
    return { ...found, id: Number(message_id) };
  };

  await api('POST', '/integrations/telegram/connection', { token: TOKEN });
  const shoes = (await api('POST', '/products', { name: 'Leather shoes', price: 1500 })).body.data;
  await alertsTo('777000');

  await t.test('the owner answers a customer by replying to the alert', async () => {
    ai.handler = ({ body }) => (body.contents.at(-1).parts[0].functionResponse ? aiReply('The shop will answer.') : aiAsks(['request_handoff', { reason: 'wants to order' }]));
    await say('I want to order shoes');
    const { id } = await alert(/needs you:\nI want to order shoes/);
    const reply = message('Yes, how many?', OWNER, { reply_to_message: { message_id: id, text: 'alert' } });
    assert.strictEqual((await sendShared(reply, 5000)).status, 200);
    assert.strictEqual((await sendShared(reply, 5000)).status, 200); // Telegram sends it twice
    const sent = telegram.calls.filter((c) => c.params.chat_id === String(SARA.id) && c.params.text === 'Yes, how many?');
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].token, TOKEN, 'the customer knows only the shop\'s bot');
    const conv = await chat();
    assert.ok(new Date(conv.ai_paused_until) > new Date());
    assert.strictEqual(conv.handoff_at, null);
    assert.strictEqual((await db('messages').where({ role: 'owner' })).length, 1);
    await alert(/✓ Sent to Sara/);
  });

  await t.test('while the AI is quiet, the owner gets every message at once', async () => {
    const asked = ai.calls.length;
    await say('I take 2');
    await alert(/Sara \(Telegram bot\):\nI take 2/);
    await say('0911223344');
    const { id, params } = await alert(/0911223344/);
    assert.strictEqual(ai.calls.length, asked);
    // An answer to the owner's own message goes on in the same chat.
    await sendShared(message('Thank you!', OWNER, { reply_to_message: { message_id: id } }));
    await alert(/✓ Sent/);

    await say('Are you there?');
    ai.handler = () => aiReply('Hello! How can I help?');
    await press(sendShared, params.reply_markup.inline_keyboard[0][0].callback_data, SARA); // not the owner
    assert.ok((await chat()).ai_paused_until);
    await press(sendShared, params.reply_markup.inline_keyboard[0][0].callback_data);
    await until('the AI answered', () => telegram.calls.find((c) => c.params.text === 'Hello! How can I help?'));
    assert.strictEqual((await chat()).ai_paused_until, null);
  });

  await t.test('only the person who gets the alerts can answer', async () => {
    const { message_id } = await db('owner_alerts').orderBy('message_id', 'desc').first();
    const before = (await db('messages').where({ role: 'owner' })).length;
    await sendShared(message('Hi', SARA, { reply_to_message: { message_id: Number(message_id) } }));
    await db('businesses').where({ id: businessId }).update({ owner_chat_id: '501' });
    await sendShared(message('Hi', OWNER, { reply_to_message: { message_id: Number(message_id) } }));
    assert.strictEqual((await db('messages').where({ role: 'owner' })).length, before);
    await alertsTo('777000');
    assert.match((await sendShared(message('Hi', OWNER))).body.text, /reply to my message/);
  });

  await t.test('a reply that cannot be sent is not lost silently', async () => {
    telegram.calls.length = 0;
    const { message_id } = await db('owner_alerts').orderBy('message_id', 'desc').first();
    telegram.handler = (call) => (call.params.chat_id === String(SARA.id) ? { ok: false, error_code: 403 } : works(call));
    await sendShared(message('Hello?', OWNER, { reply_to_message: { message_id: Number(message_id) } }));
    await alert(/Not sent.*blocked the bot/);
    telegram.handler = works;
    await sendShared(message(null, OWNER, { sticker: {}, voice: { file_id: 'v' }, reply_to_message: { message_id: Number(message_id) } }));
    await alert(/answer with a text or a photo/);
    await db('conversations').update({ ai_paused_until: null });
  });

  await t.test('a photo reaches the owner, also through another bot, and opens in the app', async () => {
    telegram.calls.length = 0;
    telegram.file = Buffer.from('a receipt');
    ai.handler = () => aiReply('Thank you, the shop will look at it.');
    await say(null, { photo: [{ file_id: 'small', width: 90 }, { file_id: 'big', width: 1280 }], caption: 'Paid' });
    const { method, token, params } = await alert(/\[Photo\] Paid/);
    assert.deepStrictEqual([method, token], ['sendPhoto', SHARED]);
    assert.strictEqual(await params.photo.text(), 'a receipt');
    assert.match(ai.calls.at(-1).body.system_instruction.parts[0].text, /the shop has just received it/);
    assert.ok((await chat()).handoff_at);
    const stored = await db('messages').whereNotNull('attachment').first();
    const url = `/conversations/${stored.conversation_id}/files/${stored.id}`;
    const file = await api('GET', url);
    assert.deepStrictEqual([file.status, file.text, file.headers.get('content-type')], [200, 'a receipt', 'image/jpeg']);
    assert.strictEqual((await api('GET', url, undefined, other)).status, 404);
    assert.strictEqual((await request('GET', `/api${url}`)).status, 401);
    // A web page from a customer must not run on our site.
    await db('messages').where({ id: stored.id }).update({ attachment: { ...stored.attachment, kind: 'document', mime: 'text/html' } });
    assert.strictEqual((await api('GET', url)).headers.get('content-type'), 'application/octet-stream');

    await alertsTo('888000');
    await say(null, { voice: { file_id: 'voice-1' } });
    const same = await alert(/\[Voice message\]/);
    assert.deepStrictEqual([same.method, same.token, same.params.voice], ['sendVoice', TOKEN, 'voice-1'], 'within the quiet time, too');
    // Replying in the shop's own bot works the same, and is no question of a customer.
    await send(message('I heard you', OWNER, { reply_to_message: { message_id: same.id } }));
    assert.ok(await db('messages').where({ role: 'owner', content: 'I heard you' }).first());
    await db('conversations').update({ ai_paused_until: null });
    await alertsTo('777000');
  });

  await t.test('a file that Telegram refuses still causes an alert', async () => {
    telegram.calls.length = 0;
    telegram.handler = (call) => (call.method === 'sendPhoto' ? { ok: false, error_code: 400 } : works(call));
    await say(null, { photo: [{ file_id: 'x', width: 90 }] });
    assert.strictEqual((await alert(/\[Photo\]/)).method, 'sendPhoto');
    await until('the text was sent', () => db('owner_alerts').orderBy('message_id', 'desc').first());
    telegram.handler = works;
  });

  await t.test('a location becomes a link to a map', async () => {
    await say(null, { location: { latitude: 9.01, longitude: 38.76 } });
    assert.strictEqual(lastPrompt(), '[Location] https://maps.google.com/?q=9.01,38.76');
  });

  await t.test('the AI knows which product is meant', async () => {
    await say('How much is this?', { reply_to_message: { message_id: 3, text: 'Leather shoes\n1,400 ETB' } });
    assert.strictEqual(lastPrompt(), '[Replying to: "Leather shoes\n1,400 ETB"]\nHow much is this?');
    const stored = await db('messages').whereNotNull('about').first();
    assert.strictEqual(stored.content, 'How much is this?');
    ai.handler = () => aiReply('It is 1400 ETB.');
    const res = await say('And now?', { quote: { text: 'Leather shoes 1,400 ETB' }, external_reply: {} });
    assert.doesNotMatch(res.body.text, /1400/, 'an old price in a post is not an offer');
    ai.handler = () => aiReply('Yes, we have it.');

    const [channel] = await db('telegram_channels').insert({ business_id: businessId, bot_id: '888000', chat_id: '-1001', title: 'Shop', added_by: '500', approved_at: new Date() }).returning('id');
    await db('telegram_channel_posts').insert({ channel_id: channel.id, message_id: 12, found: JSON.stringify({ products: [{ name: 'Leather shoes' }], unclear: [] }) });
    await say('Size 40?', { external_reply: { chat: { id: -1001, type: 'channel' }, message_id: 12 } });
    assert.match(lastPrompt(), /^\[Replying to a post about: Leather shoes\]/);
    await say('Size 40?', { external_reply: { chat: { id: -999, type: 'channel' }, message_id: 12 } });
    assert.strictEqual(lastPrompt(), 'Size 40?');
    // A phone number in the quoted text is not the customer's.
    ai.handler = ({ body }) => (body.contents.at(-1).parts[0].functionResponse ? aiReply('ok') : aiAsks(['save_contact', { phone: '0911000000' }]));
    await say('Call me', { reply_to_message: { message_id: 3, text: 'Order: 0911 00 00 00' } });
    assert.strictEqual(ai.calls.at(-1).body.contents.at(-1).parts[0].functionResponse.response.saved, false);
    ai.handler = () => aiReply('Yes, we have it.');
  });

  await t.test('someone who comes from a product need not name it', async () => {
    const people = (await db('customers')).length;
    await send(message(`/start p_${shoes.id}`, { id: 8, first_name: 'Hana' }));
    assert.strictEqual((await db('customers')).length, people, 'nothing is saved about them yet');
    await send(message('Which sizes?', { id: 8, first_name: 'Hana' }));
    assert.strictEqual(lastPrompt(), '[Came from the product: Leather shoes]\nWhich sizes?');
    await send(message('And colours?', { id: 8, first_name: 'Hana' }));
    assert.strictEqual(lastPrompt(), 'And colours?');

    const fields = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 9, first_name: 'Lily' }) };
    const signed = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n');
    const key = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    const init_data = new URLSearchParams({ ...fields, hash: crypto.createHmac('sha256', key).update(signed).digest('hex') }).toString();
    const ask = (body) => request('POST', `/api/public/shop/${shop.business.slug}/ask`, { body });
    assert.deepStrictEqual((await ask({ init_data, product_id: shoes.id })).body.data, { sent: true });
    assert.strictEqual((await ask({ init_data: 'x', product_id: shoes.id })).status, 403);
    assert.strictEqual((await ask({ init_data, product_id: businessId })).status, 404);
    await send(message('Is it real leather?', { id: 9, first_name: 'Lily' }));
    assert.match(lastPrompt(), /^\[Came from the product: Leather shoes\]/);

    const web = await request('POST', `/api/public/chat/${shop.business.slug}`, { body: { message: 'How much?', product_id: shoes.id } });
    assert.strictEqual(web.status, 200);
    assert.strictEqual(lastPrompt(), '[Came from the product: Leather shoes]\nHow much?');
    await request('POST', `/api/public/chat/${other.business.slug}`, { body: { message: 'How much?', product_id: shoes.id } });
    assert.strictEqual(lastPrompt(), 'How much?', 'another shop\'s product says nothing');
  });

  await t.test('a new post changes details, but not what the owner wrote', async () => {
    const { saveProducts } = await import('#server/services/productSave.js');
    const save = (description, price = 1500) => db.transaction((trx) => saveProducts(trx, businessId, [{ name: 'Boots', price, currency: 'ETB', is_available: true, description }]));
    const boots = () => db('products').where({ name: 'Boots', business_id: businessId }).first();
    await save('Sizes 38 to 42');
    await save('Only 38 and 39 left');
    assert.strictEqual((await boots()).description, 'Only 38 and 39 left');
    await save(null);
    assert.strictEqual((await boots()).description, 'Only 38 and 39 left');
    await api('PUT', `/products/${(await boots()).id}`, { description: 'Made in Addis. 38 and 39.' });
    const { updated: [kept] } = await save('Only 39 left');
    assert.strictEqual((await boots()).description, 'Made in Addis. 38 and 39.');
    assert.strictEqual(kept.keptDescription, 'Only 39 left');
  });

  await t.test('an edited post tells the owner about new sizes', async () => {
    const finds = (description) => { ai.handler = () => aiReply(JSON.stringify({ products: [{ name: 'Sandals', price: 700, currency: 'ETB', problem: null, sold_out: false, description }] })); };
    const post = (text) => ({ message_id: 70, chat: { id: -1001, type: 'channel', title: 'Shop' }, date: Math.floor(Date.now() / 1000) + 5, text });
    telegram.calls.length = 0;
    finds('sizes 38 39 40');
    await send({ channel_post: post('Sandals 700 birr sizes 38 39 40') });
    await until('it was saved', () => db('products').where({ name: 'Sandals', description: 'sizes 38 39 40' }).first());
    finds('size 40');
    await send({ edited_channel_post: post('Sandals 700 birr size 40') });
    await until('it was changed', () => db('products').where({ name: 'Sandals', description: 'size 40' }).first());
    await until('the owner was told', () => toOwner().some((c) => /New details:\n• Sandals: size 40/.test(c.params.text)));
  });

  await t.test('delivery and payment are known to the AI and to customers', async () => {
    assert.strictEqual((await api('PUT', '/business', { delivery_info: 'x'.repeat(1001) })).status, 422);
    assert.strictEqual((await api('PUT', '/business', { delivery_info: 'Bole for 150 Birr', payment_info: 'Telebirr or cash' })).status, 200);
    ai.handler = () => aiReply('Delivery to Bole costs 150 Birr.');
    const res = await say('Do you deliver to Bole?');
    assert.match(ai.calls.at(-1).body.system_instruction.parts[0].text, /Delivery: Bole for 150 Birr\nHow to pay: Telebirr or cash/);
    assert.match(res.body.text, /150 Birr/, 'the price check knows the amount');
    const page = await request('GET', `/api/public/business/${shop.business.slug}`);
    assert.strictEqual(page.body.data.business.payment_info, 'Telebirr or cash');
  });

  await t.test('nobody is told twice about a chat in the owner\'s own account', async () => {
    telegram.calls.length = 0;
    const { answerCustomer } = await import('#server/services/assistant.js');
    const business = await db('businesses').where({ id: businessId }).first();
    const [conv] = await db('conversations').insert({ business_id: businessId, channel: 'telegram_business', is_public: true, title: 'x', ai_paused_until: new Date(Date.now() + 1e6) }).returning('*');
    const [asked] = await db('messages').insert({ conversation_id: conv.id, role: 'user', content: 'Hi' }).returning('id');
    await answerCustomer({ business, conversationId: conv.id, channel: 'telegram_business', messageId: asked.id, text: 'Hi', type: 'telegram_business' });
    await settle();
    assert.deepStrictEqual(toOwner(), []);
  });
});
