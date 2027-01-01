import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Deleting a chat deletes everything about that customer, and nobody else', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { db } = app;
  const owner = await app.createOwner('eraser');
  const other = await app.createOwner('other');
  const api = (method, path, body) => app.request(method, `/api${path}`, { token: owner.token, body });
  const PHONE = '+251911000001';

  /** A customer with two chats, a lead, a booking and the events about them. */
  const person = async (businessId, name, phone) => {
    const add = async (table, row) => (await db(table).insert({ business_id: businessId, ...row }).returning('id'))[0].id;
    const customer = await add('customers', { name, phone });
    const lead = await add('leads', { customer_id: customer, name, phone });
    const chats = [];
    for (const channel of ['telegram', 'web_widget']) {
      const id = await add('conversations', { customer_id: customer, lead_id: lead, channel, is_public: true, title: name });
      await db('messages').insert({ conversation_id: id, role: 'user', content: `I am ${name}` });
      chats.push(id);
    }
    await db('channel_identities').insert({ business_id: businessId, customer_id: customer, channel: 'telegram', external_id: `${name}-1` });
    const appointment = await add('appointments', { customer_id: customer, customer_name: name, customer_phone: phone, date: '2027-01-05' });
    for (const data of [{ chat_id: 55, conversation_id: chats[0] }, { lead_id: lead, customer_id: customer }, { appointment_id: appointment }]) {
      await db('analytics_events').insert({ business_id: businessId, event_type: 'x', event_data: JSON.stringify({ channel: 'telegram', ...data }) });
    }
    return chats;
  };
  const TABLES = ['customers', 'leads', 'conversations', 'messages', 'appointments', 'channel_identities', 'analytics_events'];
  const everything = async () => JSON.stringify(await Promise.all(TABLES.map((table) => db(table))));
  const count = async (table, businessId) => Number((await db(table).where({ business_id: businessId }).count('id as n').first()).n);

  const [chat] = await person(owner.business.id, 'Hana', PHONE);
  await person(owner.business.id, 'Dawit', '+251911000002');
  await person(other.business.id, 'Elsewhere', PHONE); // the same person at another shop
  await db('leads').insert({ business_id: owner.business.id, name: 'Hana by hand', phone: PHONE });
  await db('appointments').insert({ business_id: owner.business.id, customer_name: 'Hana by hand', customer_phone: PHONE, date: '2027-01-06' });
  await db('leads').insert({ business_id: owner.business.id, name: 'No phone' });

  assert.strictEqual((await app.request('DELETE', `/api/conversations/${chat}`, { token: other.token })).status, 404);
  assert.strictEqual((await api('DELETE', `/conversations/${chat}`)).status, 200);
  assert.strictEqual((await api('DELETE', `/conversations/${chat}`)).status, 404);

  const left = await everything();
  assert.ok(!left.includes('Hana') && !left.includes(chat), 'nothing about Hana is left');
  for (const name of ['I am Dawit', 'I am Elsewhere', 'No phone']) assert.ok(left.includes(name), name);
  assert.deepStrictEqual(await Promise.all(['customers', 'leads', 'conversations', 'appointments'].map((table) => count(table, owner.business.id))), [1, 2, 2, 1]);
  assert.strictEqual(await count('customers', other.business.id), 1);
  const events = await db('analytics_events').where({ business_id: owner.business.id });
  assert.strictEqual(events.length, 6, 'the statistics keep their counts');
  assert.strictEqual(events.filter((e) => Object.keys(e.event_data).join() === 'channel').length, 3);

  // The owner's AI chats that repeat their number go too
  const aiChat = async (title, content) => {
    const [conv] = await db('conversations').insert({ business_id: owner.business.id, channel: 'ai_assistant', title }).returning('id');
    await db('messages').insert({ conversation_id: conv.id, role: 'assistant', content });
    return conv.id;
  };
  const named = await aiChat('Who?', 'Call 0911 000 002 about the order.');
  const unrelated = await aiChat('Stock', 'You have 2 pairs of shoes left.');

  // Deleting the customer does the same, also for one without a chat
  const dawit = await db('customers').where({ business_id: owner.business.id, name: 'Dawit' }).first();
  assert.strictEqual((await app.request('DELETE', `/api/customers/${dawit.id}`, { token: other.token })).status, 404);
  assert.strictEqual((await api('DELETE', `/customers/${dawit.id}`)).status, 200);
  assert.strictEqual((await api('DELETE', `/customers/${dawit.id}`)).status, 404);
  assert.deepStrictEqual((await db('conversations').whereIn('id', [named, unrelated]).pluck('id')), [unrelated]);
  const rest = await everything();
  assert.ok(!rest.includes('Dawit') && !rest.includes(dawit.id), 'nothing about Dawit is left');
  assert.ok(rest.includes('No phone') && rest.includes('I am Elsewhere'));
  const { id: noChat } = (await api('POST', '/customers', { name: 'Without a chat' })).body.data;
  assert.strictEqual((await api('DELETE', `/customers/${noChat}`)).status, 200);

  // A chat of an unknown visitor, and one with the owner's own co-pilot
  for (const isPublic of [true, false]) {
    const [{ id }] = await db('conversations').insert({ business_id: owner.business.id, is_public: isPublic, title: 'alone' }).returning('id');
    assert.strictEqual((await api('DELETE', `/conversations/${id}`)).status, 200);
    assert.strictEqual(await db('conversations').where({ id }).first(), undefined);
  }
  assert.strictEqual(await count('customers', owner.business.id), 0);
});
