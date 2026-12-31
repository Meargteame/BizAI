import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('A stranger who types a customer\'s phone gets nothing of theirs', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite' } });
  t.after(() => app.close());
  app.ai.handler = () => aiReply('ok');
  const { db } = app;
  const { token, business } = await app.createOwner('owner');
  const phone = '+251911000001';
  const [hana] = await db('customers').insert({ business_id: business.id, name: 'Hana', phone, email: 'hana@example.com' }).returning('*');
  await db('leads').insert({ business_id: business.id, customer_id: hana.id, name: 'Hana', phone });
  const [chat] = await db('conversations').insert({ business_id: business.id, customer_id: hana.id, channel: 'telegram', is_public: true }).returning('*');
  const post = (path, body) => app.request('POST', `/api/public/${path}/${business.slug}`, { body });
  const conversation = (id) => db('conversations').where({ id }).first();

  // In a chat message, contact details are ignored
  const { conversation_id: id } = (await post('chat', { message: 'Hi', customer_name: 'X', customer_phone: phone, customer_email: hana.email })).body.data;
  assert.deepStrictEqual([(await conversation(id)).customer_id, (await conversation(id)).lead_id], [null, null]);

  // The form makes a new customer, and the same chat keeps that one
  assert.strictEqual((await post('leads', { name: 'Stranger', phone, conversation_id: id })).status, 201);
  const { customer_id: stranger } = await conversation(id);
  assert.ok(stranger && stranger !== hana.id);
  assert.strictEqual((await post('leads', { name: 'Stranger', email: hana.email, conversation_id: id })).status, 201);
  assert.strictEqual((await post('leads', { name: 'No chat', email: hana.email })).status, 201);
  assert.strictEqual((await db('leads').where({ customer_id: stranger })).length, 2);
  assert.strictEqual((await db('leads').where({ customer_id: hana.id })).length, 1);

  assert.strictEqual((await app.request('DELETE', `/api/conversations/${id}`, { token })).status, 200);
  assert.ok(await db('customers').where({ id: hana.id }).first(), 'the real customer is still there');
  assert.ok(await conversation(chat.id));
  assert.strictEqual((await db('leads').where({ customer_id: hana.id })).length, 1);
  assert.strictEqual(await db('customers').where({ id: stranger }).first(), undefined);
});
