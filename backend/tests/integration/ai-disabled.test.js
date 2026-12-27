const test = require('node:test');
const assert = require('node:assert');
const { startTestApp } = require('../helpers/testApp');

test('AI disabled: the product says so and invents nothing', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: '' } });
  t.after(() => app.close());
  const { request, db } = app;
  const owner = await app.createOwner('salon');
  const slug = owner.business.slug;
  const O = (method, route, body) => request(method, route, { token: owner.token, body });
  await O('PUT', '/api/business', { name: 'Abeba Salon', phone: '+251911000009' });
  const lead = (await O('POST', '/api/leads', { name: 'Hana' })).body.data;

  await t.test('customers get a notice with the real business details, in their language', async () => {
    // These questions used to get a wrong greeting or invented opening hours.
    for (const message of ['Which payment methods do you accept?', 'What time do you open?', 'ዋጋ ስንት ነው?']) {
      const { data } = (await request('POST', `/api/public/chat/${slug}`, { body: { message } })).body;
      assert.strictEqual(data.ai_status, 'disabled');
      assert.ok(data.reply.includes('Abeba Salon') && data.reply.includes('+251911000009'), data.reply);
      assert.doesNotMatch(data.reply, /welcome|Monday|coffee/i);
      assert.strictEqual(/[\u1200-\u137F]/.test(data.reply), message.startsWith('ዋጋ'));
      assert.strictEqual(data.capture_lead, true);
      const stored = await db('messages').where({ conversation_id: data.conversation_id }).whereNot({ role: 'user' });
      assert.deepStrictEqual(stored.map((m) => m.role), ['system']);
    }
  });

  await t.test('owner tools return a clear error instead of made-up text', async () => {
    const conv = (await O('POST', '/api/conversations', { title: 'c' })).body.data;
    for (const [route, body] of [
      ['chat', { message: 'How many leads?' }],
      ['follow-up', { lead_id: lead.id, language: 'am' }],
      ['generate-promotion', { details: 'New haircut' }],
      ['summarize', { conversation_id: conv.id }],
      ['write-reply', { customer_message: 'Hi' }],
    ]) {
      const res = await O('POST', `/api/ai/${route}`, body);
      assert.strictEqual(res.status, 503, route);
      assert.strictEqual(res.body.code, 'ai_disabled', route);
      assert.strictEqual(res.body.data, undefined, route);
    }
  });

  await t.test('status pages report the AI as off, and no usage is recorded', async () => {
    assert.strictEqual((await request('GET', `/api/public/business/${slug}`)).body.data.ai_enabled, false);
    assert.strictEqual((await O('GET', '/api/integrations/status')).body.data.ai.enabled, false);
    assert.strictEqual((await db('ai_generations')).length, 0);
    assert.strictEqual(app.ai.calls.length, 0);
  });
});
