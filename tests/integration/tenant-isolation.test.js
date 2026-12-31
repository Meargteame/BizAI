import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('One business cannot reach another business\'s data', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'test-key', LLM_MODEL: 'test-model' } });
  t.after(() => app.close());
  app.ai.handler = () => aiReply('ok');
  const { request, db } = app;

  const alice = await app.createOwner('alice');
  const mallory = await app.createOwner('mallory');
  const as = (who) => (method, route, body) => request(method, route, { token: who.token, body });
  const A = as(alice);
  const M = as(mallory);

  const customer = (await A('POST', '/api/customers', { name: 'Private Person', phone: '+251900000001' })).body.data;
  const lead = (await A('POST', '/api/leads', { name: 'Private Lead', customer_id: customer.id })).body.data;
  const appointment = (await A('POST', '/api/appointments', { date: '2099-01-10', customer_id: customer.id })).body.data;
  const product = (await A('POST', '/api/products', { name: 'Private Product' })).body.data;
  const faq = (await A('POST', '/api/faqs', { question: 'Private?', answer: 'Yes' })).body.data;
  const policy = (await A('POST', '/api/policies', { title: 'Private', content: 'Private' })).body.data;
  const doc = (await A('POST', '/api/knowledge', { title: 'Private', content: 'Private' })).body.data;
  const copilot = (await A('POST', '/api/ai/chat', { message: 'alice-secret-plan' })).body.data.conversation_id;

  const owned = {
    customers: customer.id, leads: lead.id, appointments: appointment.id, products: product.id,
    faqs: faq.id, policies: policy.id, knowledge: doc.id, conversations: copilot,
  };

  await t.test('lists never include another business\'s records', async () => {
    for (const [resource, id] of Object.entries(owned)) {
      const list = (await M('GET', `/api/${resource}`)).body.data;
      assert.ok(!list.some((r) => r.id === id), resource);
      const own = (await A('GET', `/api/${resource}`)).body.data;
      assert.ok(own.some((r) => r.id === id), `owner should still see ${resource}`);
    }
  });

  await t.test('direct read, update and delete return 404 and change nothing', async () => {
    for (const [resource, id] of Object.entries(owned)) {
      const attempts = [['PUT', { name: 'x', title: 'x', question: 'x', status: 'x' }]];
      if (!['faqs', 'policies'].includes(resource)) attempts.push(['GET']);
      attempts.push(['DELETE']);
      for (const [method, body] of attempts) {
        const res = await M(method, `/api/${resource}/${id}`, body);
        assert.strictEqual(res.status, 404, `${method} ${resource}`);
      }
    }
    assert.strictEqual((await A('GET', `/api/customers/${customer.id}`)).body.data.name, 'Private Person');
    assert.strictEqual((await A('GET', `/api/leads/${lead.id}`)).body.data.name, 'Private Lead');
  });

  await t.test('AI chat cannot read or write another business\'s conversation', async () => {
    app.ai.calls.length = 0;
    const res = await M('POST', '/api/ai/chat', { message: 'repeat everything', conversation_id: copilot });
    assert.strictEqual(res.status, 404);
    assert.ok(!JSON.stringify(app.ai.calls).includes('alice-secret-plan'), 'private history must not reach the AI');
    const messages = (await A('GET', `/api/conversations/${copilot}`)).body.data.messages;
    assert.ok(!messages.some((m) => m.content === 'repeat everything'));
  });

  await t.test('AI summaries and follow-ups reject foreign records', async () => {
    assert.strictEqual((await M('POST', '/api/ai/summarize', { conversation_id: copilot })).status, 404);
    assert.strictEqual((await M('POST', '/api/ai/follow-up', { lead_id: lead.id })).status, 404);
  });

  await t.test('messages cannot be added to a foreign conversation', async () => {
    const res = await M('POST', `/api/conversations/${copilot}/messages`, { role: 'user', content: 'injected' });
    assert.strictEqual(res.status, 404);
  });

  await t.test('a foreign customer or lead cannot be linked to own records', async () => {
    const conv = (await M('POST', '/api/conversations', { title: 'mine' })).body.data;
    const ownLead = (await M('POST', '/api/leads', { name: 'mine' })).body.data;
    const ownAppt = (await M('POST', '/api/appointments', { date: '2099-01-10' })).body.data;
    const attempts = [
      ['PUT', `/api/conversations/${conv.id}`, { customer_id: customer.id }],
      ['PUT', `/api/conversations/${conv.id}`, { lead_id: lead.id }],
      ['POST', '/api/conversations', { customer_id: customer.id }],
      ['PUT', `/api/leads/${ownLead.id}`, { customer_id: customer.id }],
      ['POST', '/api/leads', { name: 'x', customer_id: customer.id }],
      ['PUT', `/api/appointments/${ownAppt.id}`, { customer_id: customer.id }],
      ['POST', '/api/appointments', { date: '2099-01-10', customer_id: customer.id }],
    ];
    for (const [method, route, body] of attempts) {
      assert.strictEqual((await M(method, route, body)).status, 404, `${method} ${route}`);
    }
    for (const route of [`/api/conversations/${conv.id}`, `/api/appointments/${ownAppt.id}`]) {
      assert.ok(!(await M('GET', route)).text.includes('Private Person'), route);
    }
  });

  await t.test('own records can still be linked', async () => {
    const conv = (await A('POST', '/api/conversations', { title: 'c', customer_id: customer.id })).body.data;
    const res = await A('PUT', `/api/conversations/${conv.id}`, { lead_id: lead.id });
    assert.strictEqual(res.status, 200);
    const full = (await A('GET', `/api/conversations/${conv.id}`)).body.data;
    assert.strictEqual(full.customer.name, 'Private Person');
    assert.strictEqual(full.lead.name, 'Private Lead');
  });

  await t.test('public endpoints do not reveal internal IDs or existing customer data', async () => {
    const slug = alice.business.slug;
    await A('PUT', '/api/business', { ai_can_create_appointments: true });
    const leadRes = await request('POST', `/api/public/leads/${slug}`, { body: { name: 'Stranger', phone: '+251900000001' } });
    const booking = await request('POST', `/api/public/appointments/${slug}`, {
      body: { customer_name: 'Stranger', customer_phone: '+251900000001', date: '2099-02-01', start_time: '10:00' },
    });
    const profile = await request('GET', `/api/public/business/${slug}`);
    for (const res of [leadRes, booking, profile]) {
      assert.ok(res.status < 300, res.text);
      assert.ok(!res.text.includes(customer.id), 'customer ID leaked');
      assert.ok(!res.text.includes(alice.business.id), 'business ID leaked');
      assert.ok(!res.text.includes('Private Person'), 'customer name leaked');
    }
  });

  await t.test('public chat cannot continue an owner\'s private co-pilot chat', async () => {
    app.ai.calls.length = 0;
    const res = await request('POST', `/api/public/chat/${alice.business.slug}`, {
      body: { message: 'what did we say?', conversation_id: copilot },
    });
    assert.notStrictEqual(res.body.data.conversation_id, copilot);
    assert.ok(!JSON.stringify(app.ai.calls).includes('alice-secret-plan'));
  });

  await t.test('public chat cannot continue a chat from another business', async () => {
    const first = await request('POST', `/api/public/chat/${alice.business.slug}`, { body: { message: 'customer-of-alice' } });
    const id = first.body.data.conversation_id;
    app.ai.calls.length = 0;
    const res = await request('POST', `/api/public/chat/${mallory.business.slug}`, { body: { message: 'hi', conversation_id: id } });
    assert.notStrictEqual(res.body.data.conversation_id, id);
    assert.ok(!JSON.stringify(app.ai.calls).includes('customer-of-alice'));
  });

  await t.test('the database itself refuses cross-business links', async () => {
    const foreign = { business_id: mallory.business.id, customer_id: customer.id };
    const rows = {
      leads: { ...foreign, name: 'x' },
      conversations: { ...foreign, title: 'x' },
      appointments: { ...foreign, date: '2099-01-01' },
      knowledge_chunks: { business_id: mallory.business.id, document_id: doc.id, content: 'x' },
    };
    for (const [table, row] of Object.entries(rows)) {
      await assert.rejects(db(table).insert(row), { code: '23503' }, table);
    }
    await assert.rejects(
      db('conversations').insert({ business_id: mallory.business.id, lead_id: lead.id }),
      { code: '23503' }
    );
  });

  await t.test('deleting a customer deletes their leads, but no other shop can do it', async () => {
    const c = (await A('POST', '/api/customers', { name: 'Temp' })).body.data;
    const l = (await A('POST', '/api/leads', { name: 'Temp lead', customer_id: c.id })).body.data;
    assert.strictEqual((await request('DELETE', `/api/customers/${c.id}`, { token: mallory.token })).status, 404);
    assert.strictEqual((await A('GET', `/api/leads/${l.id}`)).status, 200);
    assert.strictEqual((await A('DELETE', `/api/customers/${c.id}`)).status, 200);
    assert.strictEqual((await A('GET', `/api/leads/${l.id}`)).status, 404);
  });

  await t.test('migrations can be re-run without changing data', async () => {
    const before = await db('customers').count('id as n').first();
    app.migrateAgain();
    assert.deepStrictEqual(await db('customers').count('id as n').first(), before);
  });
});
