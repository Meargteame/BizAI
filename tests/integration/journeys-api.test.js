import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';
import { isPast, isValidDate } from '#server/lib/booking.js';

test('Core journeys: API rules', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model' } });
  t.after(() => app.close());
  app.ai.handler = () => aiReply('ok');
  const { request, db } = app;
  const owner = await app.createOwner('owner');
  const slug = owner.business.slug;
  const O = (method, route, body) => request(method, route, { token: owner.token, body });

  await t.test('an owner can sign back in with the address they registered', async () => {
    const creds = { email: 'First.Last@Gmail.com', password: 'Password123!' };
    assert.strictEqual((await request('POST', '/api/auth/register', { body: { name: 'Dotty', ...creds } })).status, 201);
    assert.strictEqual((await request('POST', '/api/auth/login', { body: creds })).status, 200);
  });

  const book = (extra = {}) => request('POST', `/api/public/appointments/${slug}`, {
    body: { customer_name: 'Sara', customer_phone: '+251911000001', service: 'Cut', date: '2099-03-05', start_time: '10:30', ...extra },
  });

  await t.test('booking respects the owner\'s setting', async () => {
    assert.strictEqual((await book()).status, 403);
    await O('PUT', '/api/business', { ai_can_create_appointments: true });
    assert.strictEqual((await book()).status, 201);
  });

  await t.test('booking rejects past, malformed and repeated requests', async () => {
    for (const bad of [{ date: '2020-01-01' }, { date: '2099-02-31' }, { date: 'soon' }, { start_time: '25:00' }, { start_time: '' }, { customer_phone: ' ' }, { notes: 'x'.repeat(2001) }, { notes: { a: 1 } }]) {
      assert.strictEqual((await book(bad)).status, 422, JSON.stringify(bad));
    }
    assert.strictEqual((await book()).status, 409);
    assert.strictEqual((await book({ customer_phone: '+251911000002' })).status, 201);
  });

  await t.test('the owner sees the exact date and time that was booked', async () => {
    const [first] = (await O('GET', '/api/appointments')).body.data;
    assert.strictEqual(first.date, '2099-03-05');
    assert.strictEqual(first.start_time, '10:30:00');
    const saved = (await O('PUT', `/api/appointments/${first.id}`, { date: first.date, start_time: '11:00', status: 'confirmed' })).body.data;
    assert.strictEqual(saved.date, '2099-03-05');
    assert.strictEqual(saved.start_time, '11:00:00');
    assert.strictEqual((await O('PUT', `/api/appointments/${first.id}`, { date: 'x' })).status, 422);
  });

  await t.test('"past" is judged in Ethiopian time', () => {
    const now = new Date('2027-01-10T21:30:00Z'); // 00:30 on 11 January in Addis Ababa
    assert.strictEqual(isPast('2027-01-10', '23:00', now), true);
    assert.strictEqual(isPast('2027-01-11', '00:29', now), true);
    assert.strictEqual(isPast('2027-01-11', '00:31', now), false);
    assert.strictEqual(isValidDate('2028-02-29'), true);
    assert.strictEqual(isValidDate('2027-02-29'), false);
  });

  const chat = (message, conversation_id) => request('POST', `/api/public/chat/${slug}`, { body: { message, conversation_id } });
  const leave = (body) => request('POST', `/api/public/leads/${slug}`, { body });

  await t.test('chat asks for contact details on the second message, and stops once they are given', async () => {
    const first = (await chat('Price?')).body.data;
    assert.strictEqual(first.capture_lead, false);
    assert.strictEqual((await chat('And delivery?', first.conversation_id)).body.data.capture_lead, true);

    const res = await leave({ name: 'Hana', phone: '0911', interest: 'x'.repeat(3000), conversation_id: first.conversation_id });
    assert.strictEqual(res.status, 201);
    assert.strictEqual((await chat('Thanks', first.conversation_id)).body.data.capture_lead, false);

    const conv = (await O('GET', `/api/conversations/${first.conversation_id}`)).body.data;
    assert.strictEqual(conv.lead.name, 'Hana');
    assert.strictEqual(conv.customer.phone, '0911');
  });

  await t.test('contact form rejects unusable details', async () => {
    for (const bad of [{ name: 'A' }, { phone: '1' }, { name: ' ', phone: '1' }, { name: 'A', phone: '1'.repeat(51) }, { name: { a: 1 }, phone: '1' }, { name: 'A', phone: '1', notes: 'x'.repeat(2001) }]) {
      assert.strictEqual((await leave(bad)).status, 422, JSON.stringify(bad));
    }
  });

  await t.test('a business always has a name', async () => {
    for (const name of ['', '  ', null, 5]) assert.strictEqual((await O('PUT', '/api/business', { name })).status, 422, JSON.stringify(name));
    assert.strictEqual((await O('PUT', '/api/business', { name: ' New name ' })).body.data.name, 'New name');
    assert.strictEqual((await O('PUT', '/api/business', { location: 'Bole' })).body.data.name, 'New name');

    const login = { email: 'nameless@example.com', password: 'Password123!' };
    const { token } = (await request('POST', '/api/auth/register', { body: { name: 'Nameless', ...login } })).body.data;
    for (const name of ['  ', 5]) assert.strictEqual((await request('POST', '/api/business', { token, body: { name } })).status, 422);
  });

  await t.test('contact details cannot be attached to another business\'s chat', async () => {
    const other = await app.createOwner('other');
    const id = (await chat('hello')).body.data.conversation_id;
    await request('POST', `/api/public/leads/${other.business.slug}`, { body: { name: 'X', phone: '1', conversation_id: id } });
    assert.strictEqual((await db('conversations').where({ id }).first()).lead_id, null);
  });

  await t.test('contact capture respects the owner\'s setting', async () => {
    await O('PUT', '/api/business', { ai_can_capture_leads: false });
    assert.strictEqual((await leave({ name: 'A', phone: '1' })).status, 403);
    const id = (await chat('one')).body.data.conversation_id;
    assert.strictEqual((await chat('two', id)).body.data.capture_lead, false);
  });
});
