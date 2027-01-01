/** Pictures, buttons, the shop inside Telegram, channel posts and live answers. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp, aiReply, aiStream } from '../helpers/testApp.js';

const SHARED = `777000:${'p'.repeat(35)}`;
const TOKEN = `888000:${'s'.repeat(35)}`;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const SARA = { id: 7, first_name: 'Sara', username: 'sara' };
const OWNER = { id: 500, first_name: 'Abeba' };

test('A shop inside Telegram', async (t) => {
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '50', TELEGRAM_BOT_TOKEN: SHARED,
  } });
  t.after(() => app.close());
  const { request, db, telegram, ai } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const shop = await app.createOwner('shop');
  const other = await app.createOwner('other');
  const businessId = shop.business.id;
  const works = ({ method, token }) => ({ ok: true, result: method === 'getMe' ? { id: Number(token.split(':')[0]), username: 'shop_bot' } : method === 'getFile' ? { file_path: 'photos/1.jpg', file_size: 204 } : { message_id: 1 } });
  telegram.handler = works;
  const owner = (method, route, body, who = shop) => request(method, `/api${route}`, { token: who.token, body });
  const calls = (method) => telegram.calls.filter((c) => c.method === method);
  const until = async (what, check) => {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise((r) => { setTimeout(r, 30); });
    }
    throw new Error(`Never happened: ${what}`);
  };
  const addProduct = async (name, price, who = shop) => (await owner('POST', '/products', { name, price }, who)).body.data;
  const upload = (id, raw = JPEG, who = shop) => request('POST', `/api/products/${id}/images`, { token: who.token, raw, headers: { 'Content-Type': 'image/jpeg' } });
  let updateId = 1;
  const send = (body) => request('POST', `/api/integrations/telegram/webhook?business_id=${businessId}&bot_id=888000`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(businessId, '888000') }, body: { update_id: updateId++, ...body },
  });
  const sendShared = (body) => request('POST', '/api/integrations/telegram/platform-webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor('platform', '777000') }, body: { update_id: updateId++, ...body },
  });
  const say = (text, chat = { id: SARA.id, type: 'private' }, from = SARA) => send({ message: { message_id: updateId, from, chat, text } });
  const press = (data, from = SARA, chat = { id: from.id, type: 'private' }) => send({ callback_query: { id: 'q', from, data, message: { message_id: 1, chat, text: 'x' } } });
  const lastPrompt = () => ai.calls.at(-1).body.system_instruction.parts[0].text;

  await owner('POST', '/integrations/telegram/connection', { token: TOKEN });
  const shoes = await addProduct('Leather shoes', 1500);
  const bag = await addProduct('Bag', 900);
  const theirs = await addProduct('Lamp', 300, other);

  await t.test('connecting a bot asks for channel posts and shows the shop next to the text box', () => {
    assert.strictEqual(calls('setMySettings').at(-1).params.supports_inline_queries, true);
    assert.ok(['channel_post', 'edited_channel_post', 'my_chat_member'].every((u) => calls('setWebhook').at(-1).params.allowed_updates.includes(u)));
    assert.deepStrictEqual(calls('setChatMenuButton').at(-1).params.menu_button, { type: 'web_app', text: 'Shop', web_app: { url: `https://bizai.example/shop/${shop.business.slug}` } });
  });

  /** Keeps these pictures of a product, in this order. */
  const arrange = (id, pictures, who = shop) => owner('PUT', `/products/${id}/images`, { pictures }, who);
  const picturesOf = async (id) => (await db('product_images').where({ product_id: id }).orderBy('sort_order')).map((row) => `/api/public/images/${row.id}`);
  const firstPicture = async (id) => (await db('products').where({ id }).first()).image_url;

  await t.test('pictures can be uploaded, seen by everybody, put in order and removed', async () => {
    assert.strictEqual((await upload(shoes.id, Buffer.from('<svg onload=alert(1)>'.repeat(20)))).status, 422);
    assert.strictEqual((await upload(shoes.id, Buffer.concat([JPEG, Buffer.alloc(1024 * 1024)]))).status, 413);
    assert.strictEqual((await upload(theirs.id)).status, 404);
    assert.strictEqual((await upload('nothing')).status, 404);
    const first = (await upload(shoes.id)).body.data.url;
    const seen = await fetch(app.url + first);
    assert.deepStrictEqual(Buffer.from(await seen.arrayBuffer()), JPEG);
    assert.strictEqual(seen.headers.get('content-type'), 'image/jpeg');
    assert.strictEqual(seen.headers.get('x-content-type-options'), 'nosniff');
    assert.match(seen.headers.get('cache-control'), /immutable/);
    assert.strictEqual((await fetch(`${app.url}${first}?1`)).status, 404, 'would get past the cache');
    const second = (await upload(shoes.id)).body.data.url;
    const third = (await upload(shoes.id)).body.data.url;
    assert.deepStrictEqual(await picturesOf(shoes.id), [first, second, third]);
    assert.strictEqual(await firstPicture(shoes.id), first);

    // The seller's pages and the shop get all of them
    const all = [first, second, third];
    const read = async (route) => (await owner('GET', route)).body.data;
    assert.deepStrictEqual((await read(`/products/${shoes.id}`)).pictures, all);
    assert.deepStrictEqual((await read('/products')).find((p) => p.id === shoes.id).pictures, all);
    assert.deepStrictEqual((await read('/products')).find((p) => p.id === bag.id).pictures, []);
    assert.deepStrictEqual((await owner('PUT', `/products/${shoes.id}`, { name: 'Leather shoes' })).body.data.pictures, all);
    const open = await request('GET', `/api/public/business/${shop.business.slug}`);
    assert.deepStrictEqual(open.body.data.products.find((p) => p.id === shoes.id).pictures, all);

    const res = await arrange(shoes.id, [third, 'https://elsewhere.example/x.jpg', first, third]);
    assert.deepStrictEqual(res.body.data.pictures, [third, first], 'only its own pictures, each once');
    assert.strictEqual(await firstPicture(shoes.id), third);
    assert.strictEqual((await fetch(app.url + second)).status, 404);
    assert.strictEqual((await arrange(theirs.id, [])).status, 404);
    assert.strictEqual((await arrange(shoes.id, [first], other)).status, 404);
    assert.strictEqual((await arrange('nothing', [])).status, 404);
    for (const wrong of [undefined, 'x', [1], [null]]) assert.strictEqual((await arrange(shoes.id, wrong)).status, 422);
    assert.deepStrictEqual(await picturesOf(shoes.id), [third, first]);

    // Two at the same moment, such as from two phones, do not pass the limit
    const more = await Promise.all(Array.from({ length: 6 }, () => upload(shoes.id)));
    assert.deepStrictEqual(more.map((r) => r.status).sort(), [201, 201, 201, 201, 422, 422]);
    assert.match(more.find((r) => r.status === 422).body.error, /6 pictures/);
    assert.deepStrictEqual((await arrange(shoes.id, [])).body.data.pictures, []);
    assert.strictEqual(await firstPicture(shoes.id), null);
    assert.strictEqual((await fetch(app.url + third)).status, 404);
  });

  const picture = (await upload(shoes.id)).body.data.url;

  await t.test('an answer about one product comes with its picture, once', async () => {
    ai.handler = () => aiReply('Yes, the Leather shoes cost 1500 ETB.');
    const res = await say('How much are the shoes?');
    assert.strictEqual(res.body, null);
    const { params } = calls('sendPhoto').at(-1);
    assert.strictEqual(params.photo, `https://bizai.example${picture}`);
    assert.strictEqual(params.caption, 'Yes, the Leather shoes cost 1500 ETB.');
    assert.strictEqual(params.reply_markup.inline_keyboard[0][0].web_app.url, `https://bizai.example/shop/${shop.business.slug}?product=${shoes.id}`);
    assert.match(lastPrompt(), /PICTURES: .*Leather shoes/);
    assert.strictEqual((await db('messages').where({ role: 'assistant' }).first()).image_url, picture);

    const again = await say('Which sizes?');
    assert.strictEqual(again.body.method, 'sendMessage');
    assert.strictEqual(calls('sendPhoto').length, 1);
    await say('Send me a photo please');
    assert.strictEqual(calls('sendPhoto').length, 2);
  });

  await t.test('without a usable picture the text comes alone', async () => {
    telegram.handler = (call) => (call.method === 'sendPhoto' ? { ok: false, error_code: 400 } : works(call));
    const res = await say('Photo again?');
    assert.strictEqual(res.body.text, 'Yes, the Leather shoes cost 1500 ETB.');
    telegram.handler = works;
    ai.handler = () => aiReply('Leather shoes are 1500 ETB and the Bag is 900 ETB.');
    const both = await say('Photo of both?');
    assert.strictEqual(both.body.method, 'sendMessage');
    assert.strictEqual(both.body.reply_markup.inline_keyboard[0][0].callback_data, 'order');
  });

  await t.test('several pictures come together when the customer asks for them', async () => {
    const more = [(await upload(shoes.id)).body.data.url, (await upload(shoes.id)).body.data.url];
    const all = [picture, ...more].map((url) => ({ type: 'photo', media: `https://bizai.example${url}` }));
    ai.handler = () => aiReply('Here are the Leather shoes.');
    telegram.calls.length = 0;
    const res = await say('Can you send pictures of the shoes?');
    assert.deepStrictEqual(calls('sendMediaGroup').map((c) => c.params), [{ chat_id: SARA.id, media: all }], 'no buttons: Telegram refuses them there');
    assert.strictEqual(calls('sendPhoto').length, 0);
    assert.strictEqual(res.body.text, 'Here are the Leather shoes.', 'the text follows, with the buttons');
    assert.ok(!JSON.stringify(res.body.reply_markup).includes('photos:'), 'they have just seen all of them');
    assert.match(lastPrompt(), /Leather shoes \(3 pictures\)/);
    const stored = await db('messages').where({ role: 'assistant' }).orderBy('created_at', 'desc').first();
    assert.deepStrictEqual([stored.image_url, stored.delivery], [picture, null]);

    // Otherwise one is enough, and a button brings the others
    ai.handler = () => aiReply('The Leather shoes cost 1500 ETB.');
    const buttons = (await say('And the price?')).body.reply_markup.inline_keyboard.flat();
    const button = buttons.find((b) => /More photos/.test(b.text));
    assert.strictEqual(button.callback_data, `photos:${shoes.id}`);
    telegram.calls.length = 0;
    assert.strictEqual((await press(button.callback_data)).status, 200);
    assert.deepStrictEqual(calls('sendMediaGroup')[0].params.media, all);
    assert.deepStrictEqual(calls('answerCallbackQuery').map((c) => c.params.show_alert), [false]);
    const handoffs = await db('conversations').where({ external_chat_id: String(SARA.id) }).first('handoff_at');
    assert.strictEqual(handoffs.handoff_at, null, 'looking at photos does not call the shop');

    // One that Telegram cannot load: the first picture still comes, with the text and the buttons
    telegram.handler = (call) => (call.method === 'sendMediaGroup' ? { ok: false, error_code: 400 } : works(call));
    telegram.calls.length = 0;
    assert.strictEqual((await say('Photos please')).body, null);
    assert.deepStrictEqual(calls('sendPhoto').map((c) => [c.params.photo, c.params.caption]), [[all[0].media, 'The Leather shoes cost 1500 ETB.']]);

    // No answer from Telegram: they may have arrived, so they are not sent again
    telegram.handler = (call) => { if (call.method === 'sendMediaGroup') throw new TypeError('timeout'); return works(call); };
    telegram.calls.length = 0;
    assert.strictEqual((await say('Photos please')).body.text, 'The Leather shoes cost 1500 ETB.');
    assert.strictEqual(calls('sendPhoto').length, 0);
    assert.strictEqual((await db('messages').where({ role: 'assistant' }).orderBy('created_at', 'desc').first()).delivery, 'unconfirmed');

    // Nothing arrives at all, and a product that is gone
    telegram.handler = (call) => (/sendMediaGroup|sendPhoto/.test(call.method) ? { ok: false, error_code: 400 } : works(call));
    telegram.calls.length = 0;
    await press(`photos:${shoes.id}`);
    assert.match(calls('answerCallbackQuery')[0].params.text, /could not be sent/);
    telegram.handler = works;
    telegram.calls.length = 0;
    for (const id of [theirs.id, crypto.randomUUID()]) await press(`photos:${id}`);
    assert.deepStrictEqual(calls('answerCallbackQuery').map((c) => [c.params.text, c.params.show_alert]), Array(2).fill(['This product is not available any more.', true]));
    assert.strictEqual(calls('sendMediaGroup').length + calls('sendPhoto').length, 0);
    await arrange(shoes.id, [picture]);
  });

  await t.test('a sold out product is not mixed up with a similar one', async () => {
    const pro = await addProduct('Leather shoes Pro', 3000);
    await owner('PUT', `/products/${pro.id}`, { is_available: false });
    ai.handler = () => aiReply('Sorry, the Leather shoes Pro are sold out.');
    const res = await say('Photo of the Leather shoes Pro?');
    assert.strictEqual(res.body.reply_markup.inline_keyboard[0][0].callback_data, 'order');
  });

  await t.test('a photo that may have arrived is not sent twice', async () => {
    ai.handler = () => aiReply('The Leather shoes cost 1500 ETB.');
    telegram.handler = (call) => { if (call.method === 'sendPhoto') throw new TypeError('timeout'); return works(call); };
    assert.strictEqual((await say('Photo of the shoes?')).body, null);
    assert.strictEqual((await db('messages').where({ role: 'assistant' }).orderBy('created_at', 'desc').first()).delivery, 'unconfirmed');
    telegram.handler = works;
  });

  await t.test('a group gets no buttons and sees nothing unfinished', async () => {
    ai.handler = () => aiReply('Yes, we have it.');
    const before = calls('sendMessageDraft').length;
    const res = await say('Prices?', { id: -100, type: 'group' });
    assert.strictEqual(res.body.reply_markup, undefined);
    assert.strictEqual(calls('sendMessageDraft').length, before);
  });

  await t.test('whole, checked sentences appear while the AI writes', async () => {
    const drafts = () => calls('sendMessageDraft').map((c) => c.params.text);
    telegram.calls.length = 0;
    const seen = (text) => () => until(`"${text}" was shown`, () => drafts().includes(text));
    ai.handler = () => aiStream(['Hello! We ha', 've it. The Leather shoes cost 15', '00 ETB. Welcome'], { wait: seen('Hello!') });
    const res = await say('Hi');
    assert.match(ai.calls.at(-1).url, /streamGenerateContent\?alt=sse$/);
    assert.strictEqual(res.body.text, 'Hello! We have it. The Leather shoes cost 1500 ETB. Welcome');
    assert.strictEqual(drafts()[0], 'Hello!', 'an empty one would stay below the answer');
    assert.deepStrictEqual(calls('sendChatAction').map((c) => c.params.action), ['typing']);
    assert.ok(drafts().every((text) => res.body.text.startsWith(text)));
    assert.ok(drafts().every((text) => !/15$/.test(text)));
    assert.ok(calls('sendMessageDraft').every((c) => c.params.chat_id === SARA.id && c.params.draft_id > 0));

    telegram.calls.length = 0;
    let n = 0;
    ai.handler = () => (n++ ? aiReply('The Bag is 900 ETB.') : aiStream(['For you it is 700 ETB. ', 'Good price! ', 'Bye'], { wait: () => new Promise((r) => { setTimeout(r, 60); }) }));
    assert.strictEqual((await say('Bag cheaper?')).body.text, 'The Bag is 900 ETB.');
    assert.ok(drafts().every((text) => !text.includes('700')), 'a wrong price is never shown');

    telegram.calls.length = 0;
    n = 0;
    ai.handler = () => (n++ ? aiReply('The Bag is 900 ETB.') : aiStream(['Good news! For', ' you 700 ETB. ', 'Bye'], { wait: seen('Good news!') }));
    assert.strictEqual((await say('Cheaper?')).body.text, 'The Bag is 900 ETB.');
    assert.deepStrictEqual(drafts(), ['Good news!', 'The Bag is 900 ETB.'], 'Telegram can only replace a text that starts like the answer');
  });

  await t.test('an answer that breaks off is not sent as if it were whole', async () => {
    ai.handler = () => aiStream(['Yes. We ha'], { finishReason: null });
    const res = await say('Do you deliver?');
    assert.match(res.body.text, /can't answer automatically/);
    assert.strictEqual(res.body.reply_markup, undefined);
  });

  await t.test('with drafts, the customer sees no sign of an answer', async () => {
    await db('businesses').where({ id: businessId }).update({ ai_draft_channels: ['telegram'] });
    telegram.calls.length = 0;
    ai.handler = () => aiReply('Yes, Leather shoes.');
    assert.strictEqual((await say('Photo of shoes?')).body, null);
    assert.strictEqual(calls('sendMessageDraft').length, 0);
    const conv = await db('conversations').where({ business_id: businessId, external_chat_id: '7' }).first();
    assert.strictEqual((await owner('GET', `/conversations/${conv.id}`)).body.data.ai_draft_image, picture, 'the owner sees what will be sent');
    assert.strictEqual((await owner('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for })).status, 201);
    assert.strictEqual(calls('sendPhoto').length, 1, 'an approved draft has the picture too');
    assert.ok(calls('sendPhoto')[0].params.reply_markup);
    await db('businesses').where({ id: businessId }).update({ ai_draft_channels: [] });
  });

  await t.test('"Order" and "Talk to the shop" tell the shop', async () => {
    await db('businesses').where({ id: businessId }).update({ owner_chat_id: '500', owner_bot_id: '888000' });
    await db('conversations').update({ owner_alerted_at: null });
    telegram.calls.length = 0;
    await Promise.all([press(`order:${shoes.id}`), press(`order:${shoes.id}`)]); // twice at once
    const toCustomer = calls('sendMessage').filter((c) => c.params.chat_id === '7');
    assert.strictEqual(toCustomer.length, 1);
    assert.match(toCustomer[0].params.text, /Leather shoes.*Nothing is ordered until/s);
    assert.doesNotMatch(toCustomer[0].params.text, /\d/);
    await until('the owner heard of it', () => calls('sendMessage').some((c) => c.params.chat_id === '500' && c.params.text.includes('wants to order: Leather shoes')));
    const conv = await db('conversations').where({ external_chat_id: '7' }).first();
    assert.match(conv.handoff_reason, /order: Leather shoes/);
    assert.strictEqual(calls('answerCallbackQuery').length, 2);

    await owner('PUT', `/conversations/${conv.id}`, { handled: true });
    await press(`order:${shoes.id}`);
    assert.ok((await db('conversations').where({ id: conv.id }).first()).handoff_at, 'a new order after the last one was handled');

    await press('talk');
    assert.match((await db('conversations').where({ external_chat_id: '7' }).first()).handoff_reason, /talk/);
    ai.handler = () => aiReply('Yes.');
    await say('Are you open?');
    const told = ai.calls.at(-1).body.contents.map((m) => m.parts[0].text);
    assert.match(told.at(-2), /can see that you would like to talk/, 'the AI knows that this was passed on already');
    await press('talk');

    await press(`order:${theirs.id}`);
    assert.match(calls('answerCallbackQuery').at(-1).params.text, /not available/);
    const count = async () => (await db('messages')).length;
    const before = await count();
    await press('order', SARA, { id: -100, type: 'group' });
    await press('order:x');
    assert.strictEqual(await count(), before);
  });

  const initData = (token = TOKEN, changes = {}) => {
    const fields = { auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'a', user: JSON.stringify({ id: 9, first_name: 'Hana' }), ...changes };
    const text = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
    const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
    return new URLSearchParams({ ...fields, hash: crypto.createHmac('sha256', key).update(text).digest('hex') }).toString();
  };
  const orderInApp = (init_data, product_id = bag.id, slug = shop.business.slug) => request('POST', `/api/public/shop/${slug}/order`, { body: { init_data, product_id } });

  await t.test('ordering in the Mini App needs a signature of this shop\'s bot', async () => {
    const res = await orderInApp(initData());
    assert.deepStrictEqual(res.body.data, { sent: true });
    assert.strictEqual(calls('sendMessage').filter((c) => c.params.chat_id === '9').length, 1);
    for (const bad of [undefined, '', 'hash=x', initData(SHARED), initData().replace('Hana', 'Eve'), initData(TOKEN, { auth_date: '1700000000' }), initData(TOKEN, { user: 'x' })]) {
      assert.strictEqual((await orderInApp(bad)).status, 403);
    }
    assert.strictEqual((await orderInApp(initData(), theirs.id)).status, 404);
    assert.strictEqual((await orderInApp(initData(), 'x')).status, 404);
    assert.strictEqual((await orderInApp(initData(), bag.id, other.business.slug)).status, 409);
    telegram.handler = (call) => (call.method === 'sendMessage' && call.params.chat_id === '10' ? { ok: false, error_code: 403 } : works(call));
    assert.deepStrictEqual((await orderInApp(initData(TOKEN, { user: '{"id":10,"first_name":"New"}' }))).body.data, { sent: false });
    assert.ok((await db('conversations').where({ external_chat_id: '10' }).first()).handoff_at, 'the shop still knows');
    telegram.handler = works;
  });

  const channel = { id: -1001, type: 'channel', title: 'Abeba Fashion', username: 'abeba' };
  const member = (status, from = OWNER, chat = channel) => ({ my_chat_member: { chat, from, new_chat_member: { status } } });
  const post = (message_id, text, more = {}) => ({ message_id, chat: channel, date: 1, text, ...more });
  const product = (name) => db('products').where({ business_id: businessId, name }).first();
  /** The AI finds these in the next post. */
  const finds = (...products) => {
    ai.handler = () => aiReply(JSON.stringify({ products: products.map((p) => ({ price: null, currency: 'ETB', problem: null, sold_out: false, description: null, ...p })) }));
  };
  const channels = async () => (await owner('GET', '/integrations/status')).body.data.telegram.channels;

  await t.test('a channel added by the owner counts at once, a stranger\'s only when allowed', async () => {
    await send(member('administrator', SARA));
    assert.deepStrictEqual((await channels()).map((c) => c.approved), [false]);
    const asked = ai.calls.length;
    await send({ channel_post: post(1, 'Dress\nPrice 10 birr') });
    assert.strictEqual(ai.calls.length, asked);
    const [{ id, added_by }] = await channels();
    assert.strictEqual(added_by, 'Sara @sara');
    assert.strictEqual((await owner('PUT', `/integrations/telegram/channels/${id}`, undefined, other)).status, 404);
    assert.strictEqual((await owner('PUT', `/integrations/telegram/channels/${id}`)).status, 200);
    assert.strictEqual((await channels())[0].approved, true);
    await send(member('left', SARA));
    assert.deepStrictEqual(await channels(), []);
    await send(member('administrator'));
    assert.deepStrictEqual((await channels()).map((c) => c.approved), [true]);
  });

  await t.test('posts add products, change prices and never guess', async () => {
    telegram.calls.length = 0;
    telegram.file = JPEG;
    const photo = [{ file_id: 's', width: 90 }, { file_id: 'm', width: 800, file_size: 200 }, { file_id: 'l', width: 2560 }];
    finds({ name: 'Summer dress', price: 2500, description: 'Cotton' });
    await send({ channel_post: { ...post(10), text: undefined, caption: 'Summer dress\nPrice 2500 birr', photo } });
    const dress = await until('the photo was saved', async () => { const p = await product('Summer dress'); return p?.image_url && p; });
    assert.strictEqual(Number(dress.price), 2500);
    assert.strictEqual(calls('getFile')[0].params.file_id, 'm');
    await until('the owner was told', () => calls('sendMessage').some((c) => /New products:.*Summer dress: 2,500 ETB/s.test(c.params.text)));

    finds({ name: 'bag', price: 800 });
    await send({ channel_post: post(11, 'Bag\nPrice 800 birr') });
    assert.ok(JSON.parse(ai.calls.at(-1).body.contents[0].parts[0].text).known_products.includes('Bag'));
    assert.strictEqual(Number((await product('Bag')).price), 800);
    finds({ name: 'Bag', problem: 'two prices' });
    await send({ channel_post: post(12, 'Bag\nPrice 700 or 750 birr') });
    assert.strictEqual(Number((await product('Bag')).price), 800);
    await until('the owner was told', () => calls('sendMessage').some((c) => /not clear:.*Bag/s.test(c.params.text)));
    finds({ name: 'Bag', price: 12 }, { name: 'Car', price: 1500 });
    await send({ channel_post: post(14, 'Bag\nPrice 12 million birr') });
    assert.strictEqual(Number((await product('Bag')).price), 800, 'a price that is not in the post is never saved');
    assert.strictEqual(await product('Car'), undefined);
    ai.handler = () => new Response('{}', { status: 400 });
    await send({ channel_post: post(15, 'Belt\nPrice 300 birr') });
    await until('the owner was told', () => calls('sendMessage').some((c) => /could not read a post/.test(c.params.text)));
    finds({ name: 'Hat', price: 1 });
    await send({ channel_post: post(13, 'Hat\nPrice 1 birr', { forward_origin: { type: 'channel' } }) });
    assert.strictEqual(await product('Hat'), undefined);
  });

  await t.test('all photos of one post reach the product, in their order', async () => {
    const photo = (name) => [{ file_id: `${name}-small`, width: 90 }, { file_id: name, width: 1280, file_size: 200 }];
    const inAlbum = (message_id, album, name) => ({ channel_post: { ...post(message_id), text: undefined, media_group_id: album, photo: photo(name) } });
    const withText = (message_id, album, name, caption) => ({ channel_post: { ...inAlbum(message_id, album, name).channel_post, caption } });
    /** Each photo is another picture, so that the order can be seen. */
    telegram.handler = (call) => {
      if (call.method === 'getFile') telegram.file = Buffer.concat([JPEG, Buffer.from(call.params.file_id)]);
      return works(call);
    };
    const shown = async (name) => (await db('product_images as i').join('products as p', 'p.id', 'i.product_id').where({ 'p.business_id': businessId, 'p.name': name }).orderBy('i.sort_order').select('i.data'))
      .map(({ data }) => data.subarray(JPEG.length).toString());

    // Some photos come before the text was read, and one after it
    finds({ name: 'Red jacket', price: 3000 });
    await send(inAlbum(62, 'a1', 'back'));
    await send(inAlbum(61, 'a1', 'side'));
    await send(inAlbum(61, 'a1', 'side')); // Telegram sends it twice
    assert.strictEqual(await product('Red jacket'), undefined);
    await send(withText(60, 'a1', 'front', 'Red jacket\nPrice 3000 birr'));
    await until('the photos that were waiting are there', async () => (await shown('Red jacket')).length === 3);
    await send(inAlbum(63, 'a1', 'label'));
    await until('the late photo is there too', async () => (await shown('Red jacket')).length === 4);
    assert.deepStrictEqual(await shown('Red jacket'), ['front', 'side', 'back', 'label']);
    assert.strictEqual((await product('Red jacket')).image_url, (await picturesOf((await product('Red jacket')).id))[0]);

    // All at the same moment, more than fit, with the text at the third
    finds({ name: 'Blue jacket', price: 3100 });
    await Promise.all([70, 71, 73, 74, 75, 76, 77, 78].map((id) => send(inAlbum(id, 'a2', `p${id}`))).concat(send(withText(72, 'a2', 'p72', 'Blue jacket\nPrice 3100 birr'))));
    await until('six photos are there', async () => (await shown('Blue jacket')).length === 6);
    await until('no photo waits', async () => !await db('telegram_album_photos').where({ album_id: 'a2', added_at: null }).first());
    const blue = await shown('Blue jacket');
    assert.deepStrictEqual(blue, [...blue].sort(), 'in the order of the post');

    // Each photo can have a text of its own
    for (const [id, name, price] of [[100, 'Green scarf', 200], [101, 'Yellow hat', 250]]) {
      finds({ name, price });
      await send(withText(id, 'a5', name, `${name}\nPrice ${price} birr`));
      await until(`the photo of ${name} is there`, async () => (await shown(name)).length === 1);
    }
    assert.deepStrictEqual([await shown('Green scarf'), await shown('Yellow hat')], [['Green scarf'], ['Yellow hat']]);

    // A product that has pictures keeps them, and a post about two products gives its photos to neither
    finds({ name: 'Red jacket', price: 2900 });
    await send(inAlbum(81, 'a3', 'new'));
    await send(withText(80, 'a3', 'newer', 'Red jacket\nPrice 2900 birr'));
    finds({ name: 'Ring', price: 400 }, { name: 'Necklace', price: 500 });
    await send(inAlbum(91, 'a4', 'ring'));
    await send(withText(90, 'a4', 'necklace', 'Ring 400 birr\nNecklace 500 birr'));
    await until('the owner was told', () => calls('sendMessage').some((c) => /Necklace: 500 ETB/.test(c.params.text)));
    assert.deepStrictEqual(await shown('Red jacket'), ['front', 'side', 'back', 'label']);
    assert.deepStrictEqual([await shown('Ring'), await shown('Necklace')], [[], []]);

    // What belongs to no product is forgotten after a day
    await db('telegram_album_photos').update({ created_at: new Date(Date.now() - 25 * 60 * 60 * 1000) });
    await send(inAlbum(99, 'a5', 'x'));
    assert.deepStrictEqual((await db('telegram_album_photos')).map((row) => row.album_id), ['a5']);
    await send({ channel_post: { ...post(100), text: undefined, photo: photo('alone') } }); // no text and no album: nothing to wait for
    assert.strictEqual((await db('telegram_album_photos')).length, 1);
    telegram.handler = works;
  });

  await t.test('different things about one product are not certain, and invented details are left out', async () => {
    finds({ name: 'Scarf', price: 500, description: 'Red silk' }, { name: 'scarf', price: 700 }, { name: 'Gloves', price: 300, description: 'Real leather' }, { name: 'Socks', price: 50, description: 'Cotton, blue' });
    await send({ channel_post: post(30, 'Scarf small 500 birr, large 700 birr\nGloves 300 birr\nSocks 50 birr, blue cotton') });
    assert.strictEqual(await product('Scarf'), undefined);
    assert.strictEqual((await product('Gloves')).description, null);
    assert.strictEqual((await product('Socks')).description, 'Cotton, blue');
  });

  await t.test('a post that could not be read, or had no clear price, still follows its edits', async () => {
    const date = Math.floor(Date.now() / 1000) + 5;
    ai.handler = () => new Response('{}', { status: 400 });
    await send({ channel_post: post(40, 'Belt 300 birr', { date }) });
    finds({ name: 'Belt', price: 350 });
    await send({ edited_channel_post: post(40, 'Belt 350 birr', { date }) });
    assert.strictEqual(Number((await product('Belt')).price), 350);
    finds({ name: 'Belt', problem: 'price in inbox' });
    await send({ channel_post: post(41, 'Belt, DM for price', { date }) });
    await send({ edited_channel_post: post(41, 'SOLD OUT', { date }) });
    assert.strictEqual((await product('Belt')).is_available, false);
  });

  await t.test('an edit only changes what was edited', async () => {
    await owner('PUT', `/products/${bag.id}`, { price: 650 });
    finds({ name: 'Bag', price: 800 });
    await send({ edited_channel_post: post(11, 'Bag\nPrice 800 birr\nCall us') }); // the price is as before
    assert.strictEqual(Number((await product('Bag')).price), 650);
    await send({ edited_channel_post: post(5, 'Bag\nPrice 100 birr') }); // from before the channel was added
    assert.strictEqual(Number((await product('Bag')).price), 650);
    const asked = ai.calls.length;
    await send({ edited_channel_post: post(11, 'Bag\nPrice 800 birr\nCall us') }); // someone reacted to it
    await send({ edited_channel_post: post(11, 'SOLD OUT!') });
    assert.strictEqual(ai.calls.length, asked);
    assert.strictEqual((await product('Bag')).is_available, false);
    assert.strictEqual(Number((await product('Bag')).price), 650);
    finds({ name: 'Bag', problem: 'a range' });
    telegram.calls.length = 0;
    await send({ edited_channel_post: post(11, 'Bag\nPrice 900 - 990 birr') });
    await until('the owner was told', () => calls('sendMessage').some((c) => /not clear:.*Bag/s.test(c.params.text)));
    finds({ name: 'Summer dress', price: 2500, description: 'Cotton' });
    await Promise.all([20, 20].map((n) => send({ channel_post: post(n, 'Summer dress\nPrice 2500 birr') }))); // Telegram sends it twice
    assert.strictEqual((await db('products').where({ name: 'Summer dress' })).length, 1);

    // What an earlier version stored has no description: editing such a post must not bring back its old price
    const row = { message_id: 20 };
    const { found } = await db('telegram_channel_posts').where(row).first();
    await db('telegram_channel_posts').where(row).update({ found: JSON.stringify({ ...found, products: found.products.map(({ description, ...p }) => p) }) });
    await db('products').where({ name: 'Summer dress' }).update({ price: 3000 });
    await send({ edited_channel_post: post(20, 'Summer dress\nPrice 2500 birr\nCotton') });
    assert.strictEqual(Number((await db('products').where({ name: 'Summer dress' }).first()).price), 3000);
  });

  await t.test('the platform\'s bot finds the shop by the person', async () => {
    const place = { ...channel, id: -2002 };
    await sendShared(member('administrator', { id: 999, first_name: 'Nobody' }, place));
    assert.match(calls('sendMessage').at(-1).params.text, /do not know which shop/);
    await db('telegram_accounts').insert({ business_id: other.business.id, bot_id: '777000', user_id: '999', approved_at: new Date() });
    await sendShared(member('administrator', { id: 999, first_name: 'Nobody' }, place));
    finds({ name: 'Lamp', price: 350 });
    await sendShared({ channel_post: { ...post(1, 'Lamp\nPrice 350 birr'), chat: place } });
    assert.strictEqual(Number((await db('products').where({ id: theirs.id }).first()).price), 350);
    await db('businesses').where({ id: businessId }).update({ owner_bot_id: '777000' });
    await sendShared(member('administrator', OWNER, place)); // another shop's owner cannot take it
    assert.strictEqual((await db('telegram_channels').where({ chat_id: '-2002' }).first()).business_id, other.business.id);
    await sendShared({ message: { message_id: 1, from: { id: 999 }, chat: { id: 999, type: 'private' }, text: '/stop' } });
    assert.strictEqual(await db('telegram_channels').where({ chat_id: '-2002' }).first(), undefined);
  });

  await t.test('a product can be sent to any chat', async () => {
    const inline = (query, from = SARA) => ({ inline_query: { id: 'i', from, query, offset: '' } });
    const answer = () => calls('answerInlineQuery').at(-1).params;
    await send(inline('shoe'));
    const [found] = answer().results;
    assert.strictEqual(answer().results.length, 1, 'neither sold out nor other products');
    assert.strictEqual(answer().is_personal, false);
    assert.match(found.input_message_content.message_text, /^Leather shoes\n1,500 ETB/);
    assert.strictEqual(found.input_message_content.link_preview_options.url, `https://bizai.example${picture}`);
    assert.strictEqual(found.reply_markup.inline_keyboard[0][0].url, `https://t.me/shop_bot?start=p_${shoes.id}`);
    const opened = (await say(`/start p_${shoes.id}`)).body;
    assert.match(opened.text, /about Leather shoes\?/);
    assert.match(opened.reply_markup.inline_keyboard[0][0].web_app.url, new RegExp(shoes.id));
    assert.match((await say(`/start p_${theirs.id}`)).body.text, /Write your question/);
    await send(inline(''));
    assert.ok(answer().results.length > 1);
    const asked = ai.calls.length;
    await send({ message: { message_id: 1, from: SARA, chat: { id: -100, type: 'group' }, text: 'Leather shoes', via_bot: { id: 888000 } } });
    await send({ channel_post: post(50, 'Leather shoes\n1,500 ETB', { via_bot: { id: 777000 } }) });
    assert.strictEqual(ai.calls.length, asked, 'a shared product is not a question or a new post');

    await sendShared(inline('', { id: 12345, first_name: 'Nobody' }));
    assert.deepStrictEqual(answer().results, []);
    assert.strictEqual(answer().button.start_parameter, 'inline');
    await db('telegram_accounts').insert({ business_id: other.business.id, bot_id: '777000', user_id: '4321', approved_at: new Date() });
    await sendShared(inline('lamp', { id: 4321, first_name: 'Seller' }));
    assert.deepStrictEqual(answer().results.map((r) => r.title), ['Lamp'], 'only their own shop');
    assert.strictEqual(answer().is_personal, true);
    assert.strictEqual(answer().results[0].reply_markup.inline_keyboard[0][0].url, `https://bizai.example/c/${other.business.slug}?product=${theirs.id}`);
  });

  await t.test('stopping someone also stops the channels they added', async () => {
    const [account] = await db('telegram_accounts').insert({ business_id: businessId, bot_id: '888000', user_id: '321', approved_at: new Date() }).returning('id');
    await send(member('administrator', { id: 321, first_name: 'Staff' }, { ...channel, id: -3003 }));
    const added = () => db('telegram_channels').where({ chat_id: '-3003' }).first();
    assert.ok((await added()).approved_at);
    await owner('PUT', `/integrations/telegram/accounts/${account.id}`, { approved: false });
    assert.strictEqual((await added()).approved_at, null);
    await owner('PUT', `/integrations/telegram/accounts/${account.id}`, { approved: true, consent: true });
    assert.ok((await added()).approved_at);
    await owner('DELETE', `/integrations/telegram/accounts/${account.id}`);
    assert.strictEqual(await added(), undefined);
  });

  await t.test('removing a channel or the bot ends it', async () => {
    const [{ id }] = await channels();
    assert.strictEqual((await owner('DELETE', `/integrations/telegram/channels/${id}`, undefined, other)).status, 404);
    assert.strictEqual((await owner('DELETE', `/integrations/telegram/channels/${id}`)).status, 200);
    assert.strictEqual(calls('leaveChat').at(-1).params.chat_id, '-1001');
    await db('businesses').where({ id: businessId }).update({ owner_bot_id: '888000' });
    await send(member('administrator'));
    assert.strictEqual((await channels()).length, 1);
    const { refreshShopBots } = await import('#server/services/telegram.js');
    telegram.calls.length = 0;
    assert.deepStrictEqual(await refreshShopBots(), { count: 1, failed: 0 });
    assert.strictEqual(calls('setMySettings').length, 0, 'what the seller changed stays');
    await owner('DELETE', '/integrations/telegram/connection');
    assert.deepStrictEqual(calls('setChatMenuButton').at(-1).params.menu_button, { type: 'default' });
    assert.strictEqual((await db('telegram_channels')).length, 0);
  });
});
