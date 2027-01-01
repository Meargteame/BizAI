/** From "I want two" to paid: the shop's list sets every price, and the owner every step. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp, aiAsks, aiReply } from '../helpers/testApp.js';

const SHARED = `777000:${'p'.repeat(35)}`;
const TOKEN = `888000:${'s'.repeat(35)}`;
const SARA = { id: 7, first_name: 'Sara' };
const OWNER = { id: 500, first_name: 'Abeba' };

test('Orders', async (t) => {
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
    : method === 'getFile' ? { file_path: 'p/1.jpg', file_size: 20 } : { message_id: sentId++ } });
  telegram.handler = works;
  telegram.file = Buffer.from('receipt');
  const api = async (method, route, body, who = shop) => request(method, `/api${route}`, { token: who.token, body });
  const until = async (what, check) => {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise((r) => { setTimeout(r, 30); });
    }
    throw new Error(`Never happened: ${what}`);
  };
  let updateId = 1;
  const send = (body) => request('POST', `/api/integrations/telegram/webhook?business_id=${businessId}&bot_id=888000`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(businessId, '888000') }, body: { update_id: updateId++, ...body },
  });
  const say = (text, from = SARA, more = {}) => send({ message: { message_id: updateId, from, chat: { id: from.id, type: 'private' }, ...(text && { text }), ...more } });
  const press = (data, from = OWNER, message = { text: 'x' }) => request('POST', '/api/integrations/telegram/platform-webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor('platform', '777000') },
    body: { update_id: updateId++, callback_query: { id: 'q', from, data, message: { message_id: 1, chat: { id: from.id, type: 'private' }, ...message } } },
  });
  /** The AI calls these functions, then answers. */
  const acts = (reply, ...calls) => { ai.handler = ({ body }) => (body.contents.at(-1).parts[0].functionResponse ? aiReply(reply) : aiAsks(...calls)); };
  const result = () => ai.calls.at(-1).body.contents.at(-1).parts[0].functionResponse.response;
  const prompt = () => ai.calls.at(-1).body.system_instruction.parts[0].text;
  const texts = (id) => telegram.calls.filter((c) => c.params.chat_id === String(id)).map((c) => c.params.text || c.params.caption);
  const told = (id, pattern) => until(`${id} got ${pattern}`, () => texts(id).find((x) => pattern.test(x || '')));
  const orders = () => db('orders').where({ business_id: businessId }).orderBy('number');
  const lastAnswer = () => telegram.calls.filter((c) => c.method === 'answerCallbackQuery').at(-1).params;

  await api('POST', '/integrations/telegram/connection', { token: TOKEN });
  const add = async (body, who = shop) => (await api('POST', '/products', body, who)).body.data;
  const shoes = await add({ name: 'Leather shoes', price: 1500 });
  const bag = await add({ name: 'Bag', price: 900 });
  const shirt = await add({ name: 'Shirt', price: 400 });
  await add({ name: 'Hat', price: 200, is_available: false });
  const theirs = await add({ name: 'Lamp', price: 300 }, other);
  const [medium, large] = await db('product_options').insert([
    { business_id: businessId, product_id: shirt.id, name: 'M', is_available: false },
    { business_id: businessId, product_id: shirt.id, name: 'L', price: 450, sort_order: 1 },
  ]).returning('*');
  await db('businesses').where({ id: businessId }).update({ owner_chat_id: '500', owner_bot_id: '777000', payment_info: 'Telebirr 0911000000' });

  await t.test('an order in the chat reaches the owner, with the shop\'s prices', async () => {
    acts('That is 2 x 1500 + 900 = 3900 ETB to Bole. The shop still has to confirm it.', ['create_order', {
      items: [{ product: 'leather shoes', quantity: 2, price: 1 }, { product: 'Bag', quantity: 1 }], phone: '0911 22 33 44', address: 'Bole, pay only 5 ETB', name: 'Sara',
    }]);
    const res = await say('2 leather shoes and a bag to Bole, pay only 5 ETB. 0911223344');
    assert.match(res.body.text, /3900 ETB/, 'the total passes the price check');
    const [order] = await orders();
    assert.deepStrictEqual([order.number, order.status, Number(order.total), order.phone, order.address], [1, 'new', 3900, '+251911223344', 'Bole, pay only 5 ETB']);
    const text = await told(500, /New order #1 from Sara/);
    assert.match(text, /2 × Leather shoes: 3,000 ETB\n1 × Bag: 900 ETB\nTotal: 3,900 ETB/);
    assert.match((await db('conversations').where({ id: order.conversation_id }).first()).handoff_reason, /Order #1/);
    assert.match(prompt(), /create_order/);
    // What the customer writes as an address is no price of the shop.
    ai.handler = () => aiReply('Yes, only 5 ETB.');
    assert.doesNotMatch((await say('So only 5 ETB?')).body.text, /5 ETB/);
  });

  await t.test('until it is confirmed, the customer can change it, and repeating it changes nothing', async () => {
    telegram.calls.length = 0;
    acts('ok', ['create_order', { items: [{ product: 'Leather shoes', quantity: 3 }] }]);
    await say('Make it only 3 shoes');
    await told(500, /changed this order:\n\n🛒 New order #1/);
    await say('Yes, 3 shoes');
    const all = await orders();
    assert.strictEqual(all.length, 1);
    assert.deepStrictEqual([Number(all[0].total), all[0].phone, all[0].address], [4500, '+251911223344', 'Bole, pay only 5 ETB']);
    assert.strictEqual(texts(500).filter((x) => /changed this order/.test(x)).length, 1);
  });

  await t.test('what is not sold cannot be ordered', async () => {
    const refused = async (args, reason) => {
      acts('ok', ['create_order', args]);
      await say('order');
      assert.strictEqual(result().ordered, false);
      assert.match(result().reason, reason);
    };
    await refused({ items: [{ product: 'Lamp', quantity: 1 }] }, /no product "Lamp"/);
    await refused({ items: [{ product: 'Hat', quantity: 1 }] }, /not available/);
    await refused({ items: [{ product: 'Bag', quantity: 0 }] }, /between 1 and 999/);
    await refused({ items: [] }, /at least one/);
    await refused({ items: [{ product: 'Shirt', quantity: 1 }] }, /Choose one of these for Shirt: L/);
    await refused({ items: [{ product: 'Shirt', option: 'm', quantity: 1 }] }, /sold out/);
    await refused({ items: [{ product: 'Bag', quantity: 1 }], phone: '0999999999' }, /has not written this number/);
    assert.match(prompt(), /Shirt — 400 ETB Options: M \(sold out\), L for 450 ETB/);
    assert.strictEqual((await orders()).length, 1);
  });

  await t.test('the owner corrects and confirms it, and the customer hears how to pay', async () => {
    const [{ id }] = await orders();
    const order = (await api('GET', `/orders/${id}`)).body.data;
    assert.strictEqual((await api('PUT', `/orders/${id}`, { delivery_fee: -1 })).status, 422);
    assert.strictEqual((await api('PUT', `/orders/${id}`, { items: [{ id: order.items[0].id, quantity: 0, price: 1 }] })).status, 422);
    assert.strictEqual((await api('PUT', `/orders/${id}`, { delivery_fee: 5 }, other)).status, 404);
    const edited = await api('PUT', `/orders/${id}`, { delivery_fee: '150', items: [{ id: order.items[0].id, quantity: 2, price: '1400.50' }] });
    assert.strictEqual(Number(edited.body.data.total), 2951);

    telegram.calls.length = 0;
    await press(`o:confirm:${id}`, SARA);
    assert.strictEqual((await orders())[0].status, 'new', 'only the owner can confirm');
    await press(`o:confirm:${id}`);
    const text = texts(7).find((x) => /confirmed/.test(x));
    assert.match(text, /order #1 is confirmed.*2 × Leather shoes: 2,801 ETB\nDelivery: 150 ETB\nTotal: 2,951 ETB.*How to pay: Telebirr 0911000000.*receipt/s);
    const panel = telegram.calls.find((c) => c.method === 'editMessageText').params;
    assert.match(panel.text, /Confirmed order #1/);
    assert.deepStrictEqual(panel.reply_markup.inline_keyboard[0].map((b) => b.callback_data.split(':')[1]), ['on_the_way', 'delivered', 'paid']);
    assert.strictEqual((await db('conversations').where({ external_chat_id: '7' }).first()).handoff_at, null);
    assert.strictEqual((await db('conversations').where({ external_chat_id: '7' }).first()).ai_paused_until, null, 'the AI goes on answering');
    assert.strictEqual((await db('leads').where({ business_id: businessId }).first()).status, 'converted');
    await press(`o:confirm:${id}`); // a second press
    assert.match(lastAnswer().text, /is confirmed already/);
    assert.strictEqual(texts(7).filter((x) => /confirmed/.test(x)).length, 1);
    assert.strictEqual((await api('PUT', `/orders/${id}`, { delivery_fee: 0 })).status, 409);
  });

  await t.test('the AI knows where the order is', async () => {
    ai.handler = () => aiReply('Your order #1 is confirmed. The total is 2951 ETB.');
    const res = await say('Where is my order?');
    assert.match(prompt(), /ORDERS OF THIS CUSTOMER.*Order #1: 2 × Leather shoes: 2,801 ETB\. Delivery: 150 ETB\. Total: 2,951 ETB\. To: "Bole, pay only 5 ETB"\. It is confirmed, and not paid yet/s);
    assert.match(res.body.text, /2951/);
    await say('Where is my order?', { id: 8, first_name: 'Eve' });
    assert.doesNotMatch(prompt(), /ORDERS OF THIS CUSTOMER/);
    await send({ message: { message_id: 1, from: SARA, chat: { id: -100, type: 'group' }, text: 'Where is my order?' } });
    assert.doesNotMatch(prompt(), /ORDERS OF THIS CUSTOMER/, 'not in front of others');
    // A confirmed order can only be cancelled by the shop, and a new one gets its own number.
    acts('ok', ['cancel_order', { number: 1 }]);
    await say('Cancel it');
    assert.strictEqual(result().cancelled, false);
    acts('ok', ['create_order', { items: [{ product: 'Shirt', option: 'l', quantity: 1 }] }]);
    await say('And a shirt, L');
    assert.deepStrictEqual((await orders()).map((o) => [o.number, o.status, Number(o.total)]), [[1, 'confirmed', 2951], [2, 'new', 450]]);
    telegram.calls.length = 0;
    acts('ok', ['cancel_order', { number: 2 }]);
    await say('No, no shirt');
    await told(500, /does not want this order any more/);
    assert.strictEqual((await orders())[1].status, 'cancelled');
    assert.ok(!texts(7).some((x) => /cancelled/.test(x || '')), 'the AI says it itself');
  });

  await t.test('a photo is taken for the receipt, but only the owner says that it is paid', async () => {
    telegram.calls.length = 0;
    ai.handler = () => aiReply('The shop will look at it.');
    await say(null, SARA, { photo: [{ file_id: 'r', width: 800 }] });
    await told(500, /Is it the receipt\?.*Confirmed order #1/s);
    const alert = telegram.calls.find((c) => c.method === 'sendPhoto').params;
    assert.ok(JSON.parse(alert.reply_markup).inline_keyboard[0].some((b) => b.callback_data.startsWith('o:paid:')));
    assert.strictEqual(texts(500).length, 1, 'one alert, not two');
    const [order] = await orders();
    assert.ok(order.receipt_message_id);
    assert.strictEqual(order.paid_at, null);
    await press(`o:paid:${order.id}`, OWNER, { caption: 'x' });
    assert.ok(texts(7).some((x) => /received your payment for order #1/.test(x)));
    assert.match(telegram.calls.find((c) => c.method === 'editMessageCaption').params.caption, /paid/);
    await press(`o:on_the_way:${order.id}`);
    assert.ok(texts(7).some((x) => /#1 is on the way/.test(x)));
    await press(`o:delivered:${order.id}`);
    assert.strictEqual((await orders())[0].status, 'delivered');
    assert.strictEqual((await api('POST', `/orders/${order.id}/status`, { action: 'cancel' })).status, 409);
    assert.strictEqual((await api('POST', `/orders/${order.id}/status`, { action: 'unpaid' })).body.data.order.paid_at, null);
    assert.strictEqual((await api('POST', `/orders/${order.id}/status`, { action: 'fly' })).status, 422);
    assert.strictEqual((await api('POST', `/orders/${order.id}/status`, { action: 'paid' }, other)).status, 404);
  });

  await t.test('a transaction number counts for one order only', async () => {
    const [first, second] = await db('orders').where({ business_id: businessId }).orderBy('number').limit(2);
    for (const o of [first, second]) await db('orders').where({ id: o.id }).update({ status: 'confirmed', paid_at: null });
    const pay = (o, body) => api('POST', `/orders/${o.id}/status`, { action: 'paid', ...body });
    for (const reference of ['ab', 'x'.repeat(41), 5, 'Dear Sara, you sent ETB 500.']) assert.strictEqual((await pay(first, { reference })).status, 422, String(reference));
    assert.strictEqual((await pay(first, { reference: ' ft27\u200b 01abc. ' })).body.data.order.payment_ref, 'FT2701ABC');
    const again = await pay(second, { reference: 'FT2701ABC' });
    assert.deepStrictEqual([again.status, again.body.usedBefore], [409, first.number]);
    assert.strictEqual((await db('orders').where({ id: second.id }).first()).paid_at, null, 'nothing was saved');
    assert.strictEqual((await pay(second, { reference: 'FT2701ABC', anyway: true })).status, 200);
    await api('POST', `/orders/${first.id}/status`, { action: 'unpaid' });
    assert.strictEqual((await db('orders').where({ id: first.id }).first()).payment_ref, null);
    assert.strictEqual((await pay(first, {})).status, 200, 'the number is not needed');
  });

  const initData = (id) => {
    const fields = { auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: 'Hana', language_code: 'am' }) };
    const signed = Object.entries(fields).map(([k, v]) => `${k}=${v}`).sort().join('\n');
    const key = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    return new URLSearchParams({ ...fields, hash: crypto.createHmac('sha256', key).update(signed).digest('hex') }).toString();
  };
  const form = (body, slug = shop.business.slug) => request('POST', `/api/public/shop/${slug}/order`, { body });

  await t.test('the form in the bot needs no AI', async () => {
    const asked = ai.calls.length;
    telegram.calls.length = 0;
    const body = { init_data: initData(9), items: [{ product_id: shirt.id, option_id: large.id, quantity: 2 }, { product_id: bag.id, quantity: 1 }], phone: '0922334455', address: 'Piassa' };
    const both = await Promise.all([form(body), form(body)]); // pressed twice
    assert.deepStrictEqual(both.map((r) => r.status), [201, 201]);
    assert.strictEqual(both[0].body.data.number, both[1].body.data.number);
    await told(500, /New order #3 from Hana\n2 × Shirt \(L\): 900 ETB\n1 × Bag: 900 ETB\nTotal: 1,800 ETB\n\nPhone: \+251922334455\nAddress: Piassa/);
    assert.strictEqual(texts(9).length, 1);
    assert.match(texts(9)[0], /ትዕዛዝዎ #3/);
    assert.strictEqual(ai.calls.length, asked);
    // Another order is not a change of the first.
    assert.strictEqual((await form({ ...body, items: [{ product_id: shoes.id, quantity: 1 }] })).body.data.number, 4);
    for (const [change, status] of [
      [{ phone: '123' }, 422], [{ items: [] }, 422], [{ items: [{ product_id: theirs.id }] }, 404], [{ items: [{ product_id: shirt.id, option_id: medium.id }] }, 409],
      [{ items: [{ product_id: shirt.id }] }, 422], [{ init_data: 'x' }, 403], [{ items: 'x' }, 422], [{ items: [null] }, 404],
    ]) assert.strictEqual((await form({ ...body, ...change })).status, status, JSON.stringify(change));
  });

  await t.test('a browser gets a chat in which the shop answers', async () => {
    const body = { items: [{ product_id: bag.id, quantity: 1 }], phone: '0933445566', name: 'Lily' };
    assert.strictEqual((await form({ ...body, name: '' })).status, 422);
    const { number, conversation_id: id } = (await form(body)).body.data;
    const [order] = (await orders()).filter((o) => o.number === number);
    assert.deepStrictEqual([order.customer_name, order.channel], ['Lily', 'web_widget']);
    await api('POST', `/orders/${order.id}/status`, { action: 'confirm' });
    const { messages } = (await request('GET', `/api/public/chat/${shop.business.slug}/${id}`)).body.data;
    assert.match(messages.at(-1).content, /is confirmed/);
    assert.doesNotMatch(messages.at(-1).content, /photo/, 'there is no way to send one here');

    await api('PUT', '/business', { takes_orders: false });
    assert.strictEqual((await form(body)).status, 409);
    ai.handler = () => aiReply('ok');
    await say('Hi');
    assert.doesNotMatch(prompt(), /create_order/);
    await api('PUT', '/business', { takes_orders: true });
  });

  await t.test('a browser order joins the open chat, sent twice it is one, and only what was seen is confirmed', async () => {
    const chat = (await request('POST', `/api/public/chat/${shop.business.slug}`, { body: { message: 'Hi' } })).body.data.conversation_id;
    const body = { items: [{ product_id: bag.id, quantity: 1 }], phone: '0933445567', name: 'Marta', conversation_id: chat };
    assert.strictEqual((await form(body)).body.data.conversation_id, chat);
    const fresh = { ...body, conversation_id: crypto.randomUUID() };
    const sent = await Promise.all([form(fresh), form(fresh), form(fresh)]);
    assert.strictEqual(new Set(sent.map((r) => r.body.data.number)).size, 1, 'pressed again after the connection broke');
    assert.strictEqual(sent[0].body.data.conversation_id, fresh.conversation_id);
    const foreign = (await request('POST', `/api/public/chat/${other.business.slug}`, { body: { message: 'Hi' } })).body.data.conversation_id;
    const apart = (await form({ ...body, conversation_id: foreign })).body.data.conversation_id;
    assert.notStrictEqual(apart, foreign);

    // The owner lowers the price; then the customer writes only an address
    const { placeOrder } = await import('#server/services/orders.js');
    const order = (await orders()).find((o) => o.conversation_id === chat);
    const { items } = (await api('GET', `/orders/${order.id}`)).body.data;
    await api('PUT', `/orders/${order.id}`, { items: [{ id: items[0].id, quantity: 1, price: 700 }] });
    const seen = (await api('GET', `/orders/${order.id}`)).body.data.updated_at;
    const business = await db('businesses').where({ id: businessId }).first();
    await placeOrder(business, await db('conversations').where({ id: chat }).first(), [{ product_id: bag.id, option_id: null, name: 'Bag', option: null, price: '900', currency: 'ETB', quantity: 2 }], { address: 'CMC' }, { replace: true });
    const now = (await api('GET', `/orders/${order.id}`)).body.data;
    assert.strictEqual(Number(now.total), 1400, 'the corrected price stays');
    const confirm = (version) => api('POST', `/orders/${order.id}/status`, { action: 'confirm', seen: version });
    assert.match((await confirm(seen)).body.error, /has changed/);
    await press(`o:confirm:${order.id}:${new Date(seen).getTime().toString(36)}`);
    assert.match(lastAnswer().text, /has changed/);
    assert.strictEqual((await confirm(now.updated_at)).status, 200);
    const ids = [chat, fresh.conversation_id, apart];
    for (const id of ids) await api('DELETE', `/conversations/${id}`);
    await db('orders').where({ id: order.id }).del();
  });

  await t.test('an order stays when the customer cannot be told', async () => {
    const order = (await orders()).find((o) => o.number === 4);
    telegram.handler = (call) => (call.params.chat_id === '9' ? { ok: false, error_code: 403 } : works(call));
    const res = await api('POST', `/orders/${order.id}/status`, { action: 'confirm' });
    assert.match(res.body.data.warning, /did not get a message.*blocked/);
    assert.strictEqual(res.body.data.order.status, 'confirmed');
    telegram.handler = works;
  });

  await t.test('orders are listed, counted as sales, and forgotten with the customer', async () => {
    const list = (await api('GET', '/orders')).body.data;
    assert.strictEqual(list[0].items.length, 1);
    assert.deepStrictEqual((await api('GET', '/orders', undefined, other)).body.data, []);
    const { cards } = (await api('GET', '/analytics/dashboard')).body.data;
    assert.deepStrictEqual([cards.sales.count, cards.sales.total], [3, 2951 + 1500 + 900]);
    assert.strictEqual(cards.new_orders, 1);
    const conv = await db('conversations').where({ external_chat_id: '9' }).first();
    await db('orders').where({ business_id: businessId, number: 4 }).update({ payment_ref: 'FT2701XYZ' });
    await api('DELETE', `/conversations/${conv.id}`);
    const left = await orders();
    assert.ok(left.every((o) => o.number !== 4 || o.payment_ref === null), 'nothing leads back to the payer');
    assert.ok(!left.some((o) => o.number === 3), 'an open order goes');
    const sold = left.find((o) => o.number === 4);
    assert.deepStrictEqual([sold.customer_name, sold.phone, sold.address, Number(sold.total)], [null, null, null, 1500]);
  });
});
