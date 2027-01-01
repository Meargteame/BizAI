/** The public forms: what the owner hears about them, and how often they can be used. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Bookings and contact forms', async (t) => {
  const app = await startTestApp({ env: { PUBLIC_URL: 'https://bizai.example', PUBLIC_RATE_LIMIT_PER_MINUTE: '40' } });
  t.after(() => app.close());
  const { request, db } = app;
  const { encrypt } = await import('#server/lib/secrets.js');
  const owner = await app.createOwner('owner');
  const quiet = await app.createOwner('quiet');
  const connect = async ({ business }, botId, owner_chat_id) => {
    await db('channel_connections').insert({ business_id: business.id, channel: 'telegram', external_id: botId, credentials: encrypt(`${botId}:token`, business.id) });
    await db('businesses').where({ id: business.id }).update({ ai_can_create_appointments: true, owner_chat_id });
  };
  await connect(owner, '1', '500');
  await connect(quiet, '2', null);

  const { calls } = app.telegram;
  const post = (path, body, { business } = owner) => request('POST', `/api/public/${path}/${business.slug}`, { body });
  const book = (start_time, who) => post('appointments', { customer_name: 'Sara', customer_phone: '+251911000001', service: 'Cut', date: '2099-03-05', start_time, notes: 'Short, please' }, who);
  const settled = () => new Promise((r) => { setTimeout(r, 300); });
  const heard = async (n) => {
    for (let i = 0; i < 100 && calls.length < n; i++) await new Promise((r) => { setTimeout(r, 30); });
    assert.strictEqual(calls.length, n);
    return calls.at(-1).params;
  };

  await t.test('the owner hears about a booking', async () => {
    assert.strictEqual((await book('10:30')).status, 201);
    const alert = await heard(1);
    assert.strictEqual(alert.chat_id, '500');
    for (const part of ['Sara', 'Cut, 2099-03-05 at 10:30', '+251911000001', 'Short, please']) assert.ok(alert.text.includes(part), part);
    assert.strictEqual(alert.reply_markup.inline_keyboard[1][0].url, 'https://bizai.example/appointments');
    assert.strictEqual((await book('10:30')).status, 409);
    await settled();
    assert.strictEqual(calls.length, 1, 'a repeated booking is not news');
  });

  await t.test('and about contact details, with the chat they came from', async () => {
    const [{ id }] = await db('conversations').insert({ business_id: owner.business.id, channel: 'web_widget', is_public: true }).returning('id');
    await post('leads', { name: 'Dawit', email: 'dawit@example.com', interest: 'Red bag', conversation_id: id });
    const alert = await heard(2);
    for (const part of ['Dawit', 'dawit@example.com', 'Red bag']) assert.ok(alert.text.includes(part), part);
    assert.ok(!alert.text.includes('Phone'));
    assert.strictEqual(alert.reply_markup.inline_keyboard[0][0].url, `https://bizai.example/conversations?chat=${id}`);
  });

  await t.test('at most ten times an hour, and only when alerts are on', async () => {
    assert.strictEqual((await book('10:30', quiet)).status, 201);
    for (let i = 0; i < 12; i++) assert.strictEqual((await post('leads', { name: 'Spam', phone: '1' })).status, 201);
    await heard(10);
    await settled();
    assert.strictEqual(calls.length, 10);
    await db('rate_limits').where({ name: 'form-alerts' }).update({ reset_at: new Date(Date.now() - 1000) });
    await post('leads', { name: 'Later', phone: '1' });
    assert.match((await heard(11)).text, /Later/);
  });

  await t.test('a full limit for forms does not stop others from opening the page', async () => {
    let status;
    for (let i = 0; i < 41 && status !== 429; i++) ({ status } = await post('leads', {}));
    assert.strictEqual(status, 429);
    for (let i = 0; i < 45; i++) assert.strictEqual((await request('GET', `/api/public/business/${owner.business.slug}`)).status, 200);
  });
});
