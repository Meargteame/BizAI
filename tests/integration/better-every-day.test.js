/** Options of products, photos from the shop, the AI switch, going on in Telegram, the weekly report and bookings. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

const SHARED = `777000:${'p'.repeat(35)}`;
const TOKEN = `888000:${'s'.repeat(35)}`;
const SARA = { id: 7, first_name: 'Sara' };
const OWNER = { id: 500, first_name: 'Abeba' };
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1), Buffer.from([0xff, 0xd9])]);
const DAY = 24 * 60 * 60 * 1000;

test('Better every day', async (t) => {
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '20', TELEGRAM_BOT_TOKEN: SHARED,
  } });
  t.after(() => app.close());
  const { request, db, telegram, ai } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const shop = await app.createOwner('shop');
  const other = await app.createOwner('other');
  const businessId = shop.business.id;
  const { slug } = shop.business;
  let sentId = 9000;
  const works = ({ method, token }) => ({ ok: true, result: method === 'getMe' ? { id: Number(token.split(':')[0]), username: 'shop_bot' }
    : method === 'getFile' ? { file_path: 'p/1.jpg', file_size: 20 } : { message_id: sentId++ } });
  telegram.handler = works;
  const api = (method, route, body, who = shop) => request(method, `/api${route}`, { token: who?.token, body });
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
  const shared = (body) => request('POST', '/api/integrations/telegram/platform-webhook', {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor('platform', '777000') }, body: { update_id: updateId++, ...body },
  });
  const press = (data, from = OWNER) => shared({ callback_query: { id: 'q', from, data, message: { message_id: 1, chat: { id: from.id, type: 'private' }, text: 'x' } } });
  const sentTo = (id) => telegram.calls.filter((c) => c.params.chat_id === String(id));
  const told = (id, pattern) => until(`${id} got ${pattern}`, () => sentTo(id).find((c) => pattern.test(c.params.text || c.params.caption || '')));
  const lastAnswer = () => telegram.calls.filter((c) => c.method === 'answerCallbackQuery').at(-1).params;
  const chatOf = (id) => db('conversations').where({ business_id: businessId, external_chat_id: String(id) }).first();
  const askPage = async (message, conversation_id) => (await request('POST', `/api/public/chat/${slug}`, { body: { message, conversation_id } })).body.data;
  const readPage = (id) => request('GET', `/api/public/chat/${slug}/${id}`);

  await api('POST', '/integrations/telegram/connection', { token: TOKEN });
  await db('businesses').where({ id: businessId }).update({ owner_chat_id: '500', owner_bot_id: '777000', ai_can_create_appointments: true });
  ai.handler = () => aiReply('Hello!');

  await t.test('sizes and colours are saved, changed and sold out one by one', async () => {
    const made = (await api('POST', '/products', { name: 'Shoes', price: 1500, options: [{ name: '42' }, { name: '43', price: 1600 }] })).body.data;
    assert.deepStrictEqual(made.options.map((o) => [o.name, o.price === null ? null : Number(o.price), o.is_available]), [['42', null, true], ['43', 1600, true]]);
    const [a, b] = made.options;
    const changed = (await api('PUT', `/products/${made.id}`, { options: [{ ...b, is_available: false }, { name: '44' }] })).body.data;
    assert.deepStrictEqual(changed.options.map((o) => o.name), ['43', '44']);
    assert.strictEqual(changed.options[0].id, b.id, 'an option that stays is the same one');
    assert.strictEqual((await api('PUT', `/products/${made.id}`, { price: 1400 })).body.data.options.length, 2, 'other changes leave them alone');
    assert.deepStrictEqual((await api('GET', '/products')).body.data.find((p) => p.id === made.id).options.length, 2);
    for (const options of [[{ name: '' }], [{ name: 'L' }, { name: 'l' }], [{ name: 'L', price: -1 }], 'L', Array(41).fill(0).map((_, i) => ({ name: `s${i}` }))]) {
      assert.strictEqual((await api('PUT', `/products/${made.id}`, { options })).status, 422, JSON.stringify(options).slice(0, 50));
    }
    assert.strictEqual((await api('POST', '/products', { name: 'Broken', options: [{ name: '' }] })).status, 422);
    assert.ok(!await db('products').where({ name: 'Broken' }).first(), 'no half product');
    // Another shop cannot take the option over
    const lamp = (await api('POST', '/products', { name: 'Lamp', options: [{ id: b.id, name: 'Big' }] }, other)).body.data;
    assert.notStrictEqual(lamp.options[0].id, b.id);
    assert.ok(a.id);

    ai.handler = () => aiReply('43 is sold out, 44 is there.');
    await askPage('Do you have shoes in 43?');
    assert.match(ai.calls.at(-1).body.system_instruction.parts[0].text, /43[^\n]*sold out/i);
    ai.handler = () => aiReply('Hello!');
  });

  await t.test('a photo goes to a customer on Telegram and on the chat page', async () => {
    assert.match((await say('Hi')).body.text, /Hello!/);
    const conv = await chatOf(7);
    const reply = (id, body, who) => api('POST', `/conversations/${id}/reply`, body, who);
    const photo = JPEG.toString('base64');
    const { body } = await reply(conv.id, { content: 'The red one', photo });
    assert.strictEqual(body.data.message.content, '[Photo] The red one');
    const sent = telegram.calls.findLast((c) => c.method === 'sendPhoto');
    assert.deepStrictEqual([sent.params.chat_id, sent.params.caption], ['7', 'The red one']);
    assert.ok(Buffer.from(await sent.params.photo.arrayBuffer()).equals(JPEG));
    assert.ok((await chatOf(7)).ai_paused_until);

    const page = await askPage('Hello');
    assert.strictEqual((await reply(page.conversation_id, { photo })).status, 201);
    const seen = (await readPage(page.conversation_id)).body.data.messages.at(-1);
    assert.strictEqual(seen.content, '[Photo]');
    const res = await fetch(app.url + seen.image_url);
    assert.ok(Buffer.from(await res.arrayBuffer()).equals(JPEG));
    assert.match(res.headers.get('cache-control'), /private/);

    for (const wrong of [{ photo: 'aGVsbG8=' }, { photo: 5 }, { photo, content: 'x'.repeat(1001) }, {}]) assert.strictEqual((await reply(conv.id, wrong)).status, 422);
    assert.strictEqual((await reply(conv.id, { photo }, other)).status, 404);

    // Refused by Telegram: nothing is stored
    const before = (await db('messages').where({ conversation_id: conv.id })).length;
    telegram.handler = (call) => (call.method === 'sendPhoto' ? { ok: false, error_code: 403 } : works(call));
    assert.ok((await reply(conv.id, { photo })).status >= 400);
    telegram.handler = works;
    assert.strictEqual((await db('messages').where({ conversation_id: conv.id })).length, before);

    await api('DELETE', `/conversations/${page.conversation_id}`);
    assert.strictEqual((await fetch(app.url + seen.image_url)).status, 404, 'deleted with the chat');
  });

  await t.test('with the AI off, customers get one notice and the owner hears of every one', async () => {
    assert.strictEqual((await api('PUT', '/business', { ai_enabled: false })).body.data.ai_enabled, false);
    const calls = ai.calls.length;
    const ali = { id: 8, first_name: 'Ali' };
    assert.ok((await say('Is anyone there?', ali)).body.text, 'a notice');
    await told(500, /Is anyone there/);
    assert.ok(!(await say('Hello???', ali)).body?.text, 'no second notice');
    await new Promise((r) => { setTimeout(r, 300); });
    assert.strictEqual(ai.calls.length, calls);
    assert.strictEqual((await request('GET', `/api/public/business/${slug}`)).body.data.ai_enabled, false);
    assert.strictEqual((await askPage('Anyone?')).ai_status === 'ok', false);
    assert.strictEqual((await api('GET', '/integrations/status')).body.data.ai.answers, false);
    await api('PUT', '/business', { ai_enabled: true });
    assert.match((await say('And now?', ali)).body.text, /^Hello!/);
  });

  await t.test('a chat from the page goes on in Telegram', async () => {
    const DAWIT = { id: 20, first_name: 'Dawit' };
    const page = await askPage('Do you have bags?');
    const id = page.conversation_id;
    assert.strictEqual((await request('GET', `/api/public/business/${slug}`)).body.data.business.telegram_bot ?? (await request('GET', `/api/public/business/${slug}`)).body.data.telegram_bot, 'shop_bot');
    await say(`/start chat_${id}`, DAWIT);
    const conv = await until('moved', () => chatOf(20));
    assert.strictEqual(conv.id, id);
    assert.strictEqual(conv.channel, 'telegram');
    assert.strictEqual((await readPage(id)).status, 404, 'the page no longer reads it');
    await say('The black one', DAWIT);
    await until('kept together', async () => (await db('messages').where({ conversation_id: id, content: 'The black one' })).length);

    // A second chat joins the first, with its booking
    const second = (await askPage('One more question')).conversation_id;
    await request('POST', `/api/public/appointments/${slug}`, { body: { customer_name: 'Dawit', customer_phone: '0911000020', service: 'Fitting', date: '2099-05-05', start_time: '10:00', conversation_id: second } });
    await say(`/start chat_${second}`, DAWIT);
    await until('joined', async () => !await db('conversations').where({ id: second }).first());
    assert.ok(await db('messages').where({ conversation_id: id, content: 'One more question' }).first());
    assert.strictEqual((await db('appointments').where({ service: 'Fitting' }).first()).conversation_id, id);

    // What the visitor had left goes along, and no second record stays behind
    const third = (await askPage('And a third')).conversation_id;
    await request('POST', `/api/public/leads/${slug}`, { body: { name: 'Dawit A', phone: '0911000021', email: 'd@example.com', conversation_id: third } });
    const { customer_id: visitor } = await db('conversations').where({ id: third }).first();
    await db('conversations').where({ id }).update({ ai_paused_until: null });
    await api('POST', `/conversations/${third}/reply`, { content: 'I am here' });
    await say(`/start chat_${third}`, DAWIT);
    await until('joined again', async () => !await db('conversations').where({ id: third }).first());
    const joined = await db('conversations').where({ id }).first();
    assert.ok(joined.ai_paused_until, 'the owner is still answering');
    assert.ok(!await db('customers').where({ id: visitor }).first());
    assert.strictEqual((await db('customers').where({ id: joined.customer_id }).first()).email, 'd@example.com');
    assert.strictEqual((await db('leads').where({ email: 'd@example.com' }).first()).customer_id, joined.customer_id);

    // Somebody else's chat on Telegram, or another shop's, cannot be opened this way
    await say(`/start chat_${id}`, { id: 21, first_name: 'Eve' });
    await new Promise((r) => { setTimeout(r, 200); });
    assert.strictEqual((await db('conversations').where({ id }).first()).external_chat_id, '20');
    const foreign = (await request('POST', `/api/public/chat/${other.business.slug}`, { body: { message: 'Hi' } })).body.data.conversation_id;
    await say(`/start chat_${foreign}`, DAWIT);
    await new Promise((r) => { setTimeout(r, 200); });
    assert.strictEqual((await db('conversations').where({ id: foreign }).first()).channel, 'web_widget');
  });

  await t.test('a booking is confirmed, moved and cancelled in the chat it came from', async () => {
    const book = (body) => request('POST', `/api/public/appointments/${slug}`, { body: { customer_name: 'Hana', customer_phone: '0911000030', service: 'Hair cut', date: '2099-03-05', start_time: '09:00', ...body } });
    const first = (await book()).body.data;
    const messages = async () => (await readPage(first.conversation_id)).body.data.messages;
    assert.match((await messages()).at(-1).content, /will confirm it here/);
    assert.strictEqual((await messages()).at(-1).id, first.message_id);
    const alert = await told(500, /Appointment request from Hana/);
    const { text: label, callback_data: data } = alert.params.reply_markup.inline_keyboard[0][0];
    assert.match(label, /Confirm/);
    await press(data, SARA);
    assert.match(lastAnswer().text, /does not work/);
    await press(data);
    assert.match((await messages()).at(-1).content, /confirmed: 2099-03-05 at 09:00 \(3:00 in the morning, Ethiopian time\)/);
    await press(data);
    assert.match(lastAnswer().text, /confirmed already/);

    const { id } = await db('appointments').where({ customer_phone: '0911000030' }).first('id');
    const put = async (body, who) => api('PUT', `/appointments/${id}`, body, who);
    assert.strictEqual((await put({ status: 'maybe' })).status, 422);
    assert.strictEqual((await put({ status: 'cancelled' }, other)).status, 404);
    const before = (await messages()).length;
    await put({ notes: 'Short', status: 'confirmed', date: '2099-03-05', start_time: '09:00' });
    assert.strictEqual((await messages()).length, before, 'nothing changed for the customer');
    assert.strictEqual((await put({ status: 'pending', seen_status: 'pending' })).status, 409, 'an old page does not undo it');
    await put({ start_time: '11:00' });
    assert.match((await messages()).at(-1).content, /new time: 2099-03-05 at 11:00/);
    assert.strictEqual((await put({ status: 'cancelled' })).body.data.warning, null);
    assert.match((await messages()).at(-1).content, /was cancelled/);

    // Typed in by the shop: there is no chat, and that is no problem
    const own = (await api('POST', '/appointments', { customer_name: 'Walk-in', date: '2099-03-06', start_time: '09:00' })).body.data;
    assert.strictEqual((await api('PUT', `/appointments/${own.id}`, { status: 'confirmed' })).body.data.warning, null);

    // In an Amharic chat, in Amharic; never in a chat of another shop
    const chat = (await askPage('ሰላም')).conversation_id;
    assert.strictEqual((await book({ customer_phone: '0911000031', conversation_id: chat })).body.data.conversation_id, chat);
    assert.match((await readPage(chat)).body.data.messages.at(-1).content, /የቀጠሮ ጥያቄዎ/);
    const foreign = (await request('POST', `/api/public/chat/${other.business.slug}`, { body: { message: 'Hi' } })).body.data.conversation_id;
    assert.notStrictEqual((await book({ customer_phone: '0911000032', conversation_id: foreign })).body.data.conversation_id, foreign);
    // Somebody who types a known number does not become that customer
    const known = await db('customers').where({ phone: '+251911000030' }).first('id');
    await book({ customer_phone: '0911000030', start_time: '15:00' });
    assert.strictEqual((await db('appointments').where({ customer_id: known.id })).length, 1);
  });

  await t.test('a lead leads to its chat', async () => {
    const leads = (await api('GET', '/leads')).body.data;
    const sara = leads.find((l) => l.name === 'Sara');
    assert.strictEqual(sara.conversation_id, (await chatOf(7)).id);
    await api('POST', '/leads', { name: 'By hand' });
    assert.strictEqual((await api('GET', '/leads')).body.data.find((l) => l.name === 'By hand').conversation_id, null);
    assert.strictEqual((await api('GET', '/leads?status=new&search=hand')).body.data.length, 1);
  });

  await t.test('the weekly report comes once, on time, and can be stopped', async () => {
    const { mondayOf, sendWeeklyReports } = await import('#server/services/weeklyReport.js');
    assert.strictEqual(mondayOf(new Date('2026-12-27T20:59:00Z')), '2026-12-21', 'still Sunday in Addis Ababa');
    assert.strictEqual(mondayOf(new Date('2026-12-27T21:00:00Z')), '2026-12-28');
    const next = new Date(new Date(`${mondayOf()}T06:00:00Z`).getTime() + 7 * DAY);
    const [order] = await db('orders').insert({ business_id: businessId, number: 900, channel: 'telegram', currency: 'ETB', status: 'confirmed', total: 3000, confirmed_at: new Date() }).returning('*');
    await db('order_items').insert({ order_id: order.id, name: 'Shoes', quantity: 2, price: 1500 });
    assert.strictEqual(await sendWeeklyReports(next), 1);
    const { params } = await told(500, /Last week at/);
    for (const part of ['Confirmed orders: 1', 'Sales: 3,000 ETB', 'Sold most: Shoes (2)']) assert.ok(params.text.includes(part), `${part} in ${params.text}`);
    assert.strictEqual(await sendWeeklyReports(next), 0, 'twice on one day');
    assert.strictEqual(await sendWeeklyReports(new Date(next.getTime() + 21 * DAY)), 0, 'nothing happened in that week');
    const stop = params.reply_markup.inline_keyboard[0][1].callback_data;
    await press(stop, SARA);
    assert.strictEqual((await db('businesses').where({ id: businessId }).first()).weekly_report, true);
    await press(stop);
    assert.strictEqual((await db('businesses').where({ id: businessId }).first()).weekly_report, false);
    assert.strictEqual((await api('PUT', '/business', { weekly_report: true })).body.data.weekly_report, true);
    assert.strictEqual((await request('GET', '/api/cron/daily')).status, 200);
  });
});
