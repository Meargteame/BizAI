/** The daily reminder about orders and bookings that wait. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

const SHARED = `777000:${'p'.repeat(35)}`;
const HOUR = 60 * 60 * 1000;

test('The owner is reminded of what waits', async (t) => {
  const app = await startTestApp({ env: { TELEGRAM_BOT_TOKEN: SHARED, PUBLIC_URL: 'https://bizai.example' } });
  t.after(() => app.close());
  const { db, telegram, request } = app;
  const { sendReminders } = await import('#server/services/reminders.js');
  const { PLATFORM_BOT_ID } = await import('#server/services/telegram.js');
  const { localDate } = await import('#server/lib/time.js');
  telegram.handler = () => ({ ok: true, result: { message_id: 1 } });
  const shop = await app.createOwner('shop');
  const quiet = await app.createOwner('quiet'); // has not turned alerts on
  const businessId = shop.business.id;
  await db('businesses').where({ id: businessId }).update({ owner_chat_id: '500', owner_bot_id: PLATFORM_BOT_ID });

  const now = new Date();
  const ago = (hours) => new Date(now - hours * HOUR);
  const order = (number, hours, more = {}) => db('orders').insert({ business_id: businessId, number, channel: 'telegram', currency: 'ETB', total: 100, status: 'new', created_at: ago(hours), ...more });
  const booking = (days, hours, more = {}) => db('appointments').insert({ business_id: businessId, service: 'Cut', date: localDate(new Date(now.getTime() + days * 24 * HOUR)), status: 'pending', created_at: ago(hours), ...more });
  const reminders = () => telegram.calls.filter((c) => c.method === 'sendMessage' && /Still waiting/.test(c.params.text));

  await order(1, 2);
  await order(2, 30);
  await order(3, 0.1); // has just come in
  await order(4, 24 * 8); // left for a week
  await order(5, 2, { status: 'confirmed' });
  await booking(3, 2);
  await booking(-2, 50); // its day has passed
  await order(1, 2, { business_id: quiet.business.id });

  await t.test('once a day, with what is due', async () => {
    assert.strictEqual(await sendReminders(now), 1);
    assert.strictEqual(await sendReminders(now), 0);
    const [{ params }] = reminders();
    assert.strictEqual(params.chat_id, '500');
    assert.match(params.text, /: orders #1, #2 and 1 booking\.$/);
    assert.deepStrictEqual(params.reply_markup.inline_keyboard[0].map((b) => b.url), ['https://bizai.example/orders?show=new', 'https://bizai.example/appointments']);
    assert.strictEqual(reminders().length, 1);
  });

  await t.test('again the next day, until it is handled', async () => {
    const tomorrow = new Date(now.getTime() + 24 * HOUR);
    await db('appointments').where({ business_id: businessId }).update({ status: 'confirmed' });
    assert.strictEqual(await sendReminders(tomorrow), 1);
    const { params } = reminders().at(-1);
    assert.match(params.text, /: orders #1, #2, #3\.$/);
    assert.strictEqual(params.reply_markup.inline_keyboard[0].length, 1);
    await db('orders').where({ business_id: businessId }).update({ status: 'confirmed' });
    assert.strictEqual(await sendReminders(new Date(now.getTime() + 48 * HOUR)), 0);
  });

  await t.test('not to a paused shop, and the daily job sends them', async () => {
    await order(6, 2);
    await db('businesses').where({ id: businessId }).update({ paused_at: now, reminded_on: null });
    assert.strictEqual(await sendReminders(now), 0);
    await db('businesses').where({ id: businessId }).update({ paused_at: null });
    const before = reminders().length;
    assert.strictEqual((await request('GET', '/api/cron/daily')).status, 200);
    assert.strictEqual(reminders().length, before + 1);
    assert.ok(!('reminded_on' in (await request('GET', '/api/business', { token: shop.token })).body.data));
  });
});
