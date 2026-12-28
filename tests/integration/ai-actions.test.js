import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply, aiAsks } from '../helpers/testApp.js';

test('The AI can act, but the server decides', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite' } });
  t.after(() => app.close());
  const { request, db } = app;
  const owner = await app.createOwner('owner');
  const other = await app.createOwner('other');
  const { id: business_id, slug } = owner.business;
  const O = (method, route, body, token = owner.token) => request(method, `/api${route}`, { token, body });
  const chat = async (message, conversation_id) => (await request('POST', `/api/public/chat/${slug}`, { body: { message, conversation_id } })).body.data;
  const turns = (...replies) => { app.ai.calls.length = 0; app.ai.handler = () => replies.shift()(); };
  const names = (call) => call.body.tools?.[0].functionDeclarations.map((f) => f.name);
  const result = (call) => call.body.contents.at(-1).parts[0].functionResponse;
  const conversation = (id) => db('conversations').where({ id }).first();

  await t.test('a phone number the customer wrote becomes a lead', async () => {
    turns(() => aiAsks(['save_contact', { phone: '0911 223344', name: 'Sara', interest: 'Habesha Kemis, size M' }]), () => aiReply('Thank you Sara, I saved your number.'));
    const data = await chat('I am Sara, call me on 0911 22 33 44 about the kemis');
    assert.strictEqual(data.reply, 'Thank you Sara, I saved your number.');
    assert.strictEqual(data.capture_lead, false, 'no form for what they already gave');
    const [lead] = (await O('GET', '/leads')).body.data;
    assert.deepStrictEqual([lead.name, lead.phone, lead.interest, lead.source, lead.status], ['Sara', '+251911223344', 'Habesha Kemis, size M', 'web_widget', 'new']);
    assert.strictEqual((await conversation(data.conversation_id)).lead_id, lead.id);

    const [first, second] = app.ai.calls;
    assert.deepStrictEqual(names(first), ['save_contact', 'request_handoff']);
    assert.deepStrictEqual(second.body.contents.at(-2), { role: 'model', parts: [{ functionCall: { id: 'call-0', name: 'save_contact', args: { phone: '0911 223344', name: 'Sara', interest: 'Habesha Kemis, size M' } }, thoughtSignature: 'signed' }] }, 'sent back unchanged');
    assert.deepStrictEqual([second.body.contents.at(-1).role, result(second)], ['user', { id: 'call-0', name: 'save_contact', response: { saved: true, phone: '+251911223344' } }]);

    // A second number corrects the first one
    turns(() => aiAsks(['save_contact', { phone: '0922334455' }]), () => aiReply('Changed.'));
    await chat('Sorry, use 0922334455 instead', data.conversation_id);
    const leads = (await O('GET', '/leads')).body.data;
    assert.deepStrictEqual(leads.map((l) => [l.name, l.phone, l.interest]), [['Sara', '+251922334455', 'Habesha Kemis, size M']]);
  });

  await t.test('a number the customer never wrote is not saved, and nobody else\'s record is opened', async () => {
    const before = [await db('customers'), await db('leads')];
    turns(() => aiAsks(['save_contact', { phone: '0911999999' }]), () => aiReply('ok'));
    await chat('Call me please');
    assert.strictEqual(result(app.ai.calls[1]).response.saved, false);
    assert.deepStrictEqual([await db('customers'), await db('leads')], before);

    turns(() => aiAsks(['save_contact', { phone: '0922334455' }]), () => aiReply('ok'));
    const data = await chat('My number is 0922334455'); // Sara's, typed by someone else
    const conv = await conversation(data.conversation_id);
    assert.notStrictEqual(conv.customer_id, before[0][0].id);
    assert.strictEqual((await db('customers').where({ id: conv.customer_id }).first()).name, 'Chat visitor');
  });

  await t.test('a request for a person stays marked until the owner has answered', async () => {
    const waiting = async () => (await O('GET', '/analytics/waiting')).body.data.waiting;
    const before = await waiting();
    turns(() => aiAsks(['request_handoff', { reason: 'Wants to order 20 dresses' }]), () => aiReply('I told the shop. They will answer here.'));
    const { conversation_id: id, reply } = await chat('Can I talk to the owner about 20 dresses?');
    assert.match(reply, /I told the shop/);
    assert.strictEqual((await conversation(id)).handoff_reason, 'Wants to order 20 dresses');
    assert.strictEqual(await waiting(), before + 1);

    turns(() => aiReply('Yes, on Saturday too.'));
    assert.strictEqual((await chat('Are you open on Saturday?', id)).ai_status, 'ok', 'the AI still helps meanwhile');
    assert.strictEqual(await waiting(), before + 1);

    assert.strictEqual((await O('PUT', `/conversations/${id}`, { handled: true }, other.token)).status, 404);
    await O('POST', `/conversations/${id}/reply`, { content: 'Hello, this is the owner.' });
    assert.strictEqual((await conversation(id)).handoff_at, null);
    assert.strictEqual(await waiting(), before);
    await db('conversations').where({ id }).update({ handoff_at: new Date() });
    await O('PUT', `/conversations/${id}`, { handled: true });
    assert.strictEqual(await waiting(), before);
  });

  await t.test('the AI only gets the actions that fit the shop', async () => {
    turns(() => aiAsks(['save_contact', { phone: '0933445566' }]), () => aiReply('ok'));
    await O('PUT', '/business', { ai_can_capture_leads: false, ai_draft_channels: [] });
    const count = (await db('leads')).length;
    await chat('My number is 0933445566');
    assert.deepStrictEqual(names(app.ai.calls[0]), ['request_handoff']);
    assert.deepStrictEqual(result(app.ai.calls[1]).response, { error: 'There is no such function.' });
    assert.strictEqual((await db('leads')).length, count);

    await O('PUT', '/business', { ai_draft_channels: ['web_widget'] });
    turns(() => aiReply('ok'));
    await chat('Hello');
    assert.strictEqual(app.ai.calls[0].body.tools, undefined);
    await O('PUT', '/business', { ai_can_capture_leads: true, ai_draft_channels: [] });

    turns(() => aiReply('ok'));
    await O('POST', '/ai/chat', { message: 'Hello' });
    assert.strictEqual(app.ai.calls[0].body.tools, undefined, 'the owner\'s own assistant has none');
  });

  await t.test('an action that fails does not stop the answer, nor pretend it worked', async () => {
    await db.raw('alter table leads rename to leads_gone');
    turns(() => aiAsks(['save_contact', { phone: '0944556677' }]), () => aiReply('Please call the shop.'));
    const data = await chat('0944556677').finally(() => db.raw('alter table leads_gone rename to leads'));
    assert.strictEqual(data.reply, 'Please call the shop.');
    assert.match(result(app.ai.calls[1]).response.error, /did not work/);
    assert.strictEqual(await db('customers').where({ phone: '+251944556677' }).first(), undefined, 'nothing is left half done');
  });

  await t.test('an AI that keeps asking for actions is made to answer, and every step is paid for', async () => {
    const spent = async () => (await db('ai_generations')).length;
    const before = await spent();
    app.ai.calls.length = 0;
    app.ai.handler = ({ body }) => (body.toolConfig.functionCallingConfig.mode === 'AUTO' ? aiAsks(['request_handoff', { reason: 'x' }]) : aiReply('Finally.'));
    assert.strictEqual((await chat('Hi')).reply, 'Finally.');
    assert.deepStrictEqual(app.ai.calls.map((c) => c.body.toolConfig.functionCallingConfig.mode), ['AUTO', 'AUTO', 'AUTO', 'NONE']);
    assert.strictEqual(await spent(), before + 4);
  });

  await t.test('a large catalogue is searched instead of sent with every question', async () => {
    await db('products').insert(Array.from({ length: 200 }, (_, i) => ({ business_id, name: `Item ${i}`, price: 100 + i, category: 'Things' })));
    await db('products').insert([
      { business_id, name: 'Red Umbrella', price: 777, category: 'Rain' },
      { business_id: other.business.id, name: 'Secret Umbrella', price: 1 },
    ]);
    turns(() => aiAsks(['find_product', { query: 'umbrella' }]), () => aiReply('ጃንጥላው 777 ብር ነው።'));
    const data = await chat('ጃንጥላ አላችሁ?');
    assert.strictEqual(data.ai_status, 'ok', 'a price that was looked up passes the price check');
    const prompt = app.ai.calls[0].body.system_instruction.parts[0].text;
    assert.match(prompt, /and 201 more products: search for them/);
    assert.ok(!prompt.includes('Item 5'));
    assert.deepStrictEqual(result(app.ai.calls[1]).response.found, [{ name: 'Red Umbrella', price: '777 ETB', available: true }]);

    turns(() => aiAsks(['find_product', { query: 'car' }]), () => aiReply('We do not sell cars.'));
    await chat('A red umbrella or a car?');
    assert.match(app.ai.calls[0].body.system_instruction.parts[0].text, /Red Umbrella — 777 ETB/, 'what fits the question is listed at once');
    assert.deepStrictEqual(result(app.ai.calls[1]).response.categories, ['Things', 'Rain']);
  });
});
