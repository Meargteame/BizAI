/** Answering on WhatsApp, against a stand-in for Meta. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('WhatsApp', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-2.5-flash', WHATSAPP_ACCESS_TOKEN: 'wa-token', ANSWER_DELAY_MS: '150' } });
  t.after(() => app.close());
  const { db, ai, request } = app;
  const owner = await app.createOwner('wa');
  const other = await app.createOwner('wa-other');
  await db('channel_connections').insert([
    { business_id: owner.business.id, channel: 'whatsapp', external_id: '10001', display_name: '+251911000000' },
    { business_id: other.business.id, channel: 'whatsapp', external_id: '20002' },
  ]);
  const api = (method, path, body) => request(method, `/api${path}`, { token: owner.token, body });

  const sent = [];
  let meta = null; // the next answers; null accepts everything
  const normal = globalThis.fetch;
  t.after(() => { globalThis.fetch = normal; });
  globalThis.fetch = async (input, init) => {
    if (!String(input).startsWith('https://graph.facebook.com/')) return normal(input, init);
    sent.push({ url: String(input), auth: init.headers.Authorization, ...JSON.parse(init.body) });
    if (meta) return meta();
    return Response.json({ messages: [{ id: `wamid.out${sent.length}` }] });
  };
  const refuse = (code) => () => Response.json({ error: { code, message: 'no' } }, { status: 400 });

  let n = 0;
  const post = (value, number = '10001') => {
    const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: number }, ...value } }] }] });
    return request('POST', '/api/integrations/whatsapp/webhook', { raw, headers: { 'X-Hub-Signature-256': `sha256=${crypto.createHmac('sha256', 'test-app-secret').update(raw).digest('hex')}` } });
  };
  const write = (from, body, extra = {}) => post({
    contacts: [{ wa_id: from, profile: { name: 'Hana' } }],
    messages: [{ from, id: `wamid.in${++n}`, type: 'text', text: { body }, ...extra }],
  });
  const chat = (from) => db('conversations').where({ external_chat_id: `10001:${from}` }).first();
  const messages = async (from) => db('messages').where({ conversation_id: (await chat(from)).id }).orderBy('created_at');
  const until = async (check, what) => {
    for (let i = 0; i < 100; i++) { if (await check()) return; await new Promise((r) => { setTimeout(r, 50); }); }
    assert.fail(`Timed out: ${what}`);
  };
  const quiet = () => new Promise((r) => { setTimeout(r, 500); });

  await t.test('several short messages get one answer, from the shop\'s own number', async () => {
    ai.handler = () => aiReply('Hello Hana! We are open today.');
    assert.strictEqual((await write('251911000001', 'Hello')).status, 200);
    assert.strictEqual((await write('251911000001', 'Are you open?')).status, 200);
    await until(() => sent.length, 'an answer');
    await quiet();
    assert.strictEqual(sent.length, 1);
    assert.match(sent[0].url, /\/v\d+\.0\/10001\/messages$/);
    assert.deepStrictEqual([sent[0].auth, sent[0].to, sent[0].type, sent[0].text.body], ['Bearer wa-token', '251911000001', 'text', 'Hello Hana! We are open today.']);
    assert.deepStrictEqual((await messages('251911000001')).map((m) => m.role), ['user', 'user', 'assistant']);
    assert.strictEqual((await db('customers').where({ phone: '251911000001' }).first()).name, 'Hana');
  });

  await t.test('a repeated delivery is not answered again, and photos without words are ignored', async () => {
    const before = sent.length;
    await write('251911000001', 'x', { id: 'wamid.in2' });
    await write('251911000009', '', { type: 'image', text: undefined, image: { id: '1' } });
    await quiet();
    assert.strictEqual(sent.length, before);
    assert.strictEqual(await chat('251911000009'), undefined);
    await write('251911000008', '', { type: 'image', text: undefined, image: { id: '1', caption: 'Do you have this?' } });
    await until(() => sent.length > before, 'an answer to the caption');
    assert.strictEqual((await messages('251911000008'))[0].content, 'Do you have this?');
  });

  await t.test('when the AI fails, the customer gets a notice', async () => {
    ai.handler = () => new Response('{}', { status: 400 });
    await write('251911000002', 'Hello?');
    await until(async () => (await messages('251911000002')).length === 2, 'the notice');
    assert.strictEqual((await messages('251911000002'))[1].role, 'system');
    ai.handler = () => aiReply('Hi!');
  });

  await t.test('the owner replies, and learns when it did not arrive', async () => {
    const conv = await chat('251911000001');
    const { body } = await api('POST', `/conversations/${conv.id}/reply`, { content: 'This is Sara.' });
    assert.strictEqual(sent.at(-1).text.body, 'This is Sara.');
    const failed = { statuses: [{ id: `wamid.out${sent.length}`, status: 'failed', errors: [{ code: 131026 }] }] };
    const delivery = async () => (await db('messages').where({ id: body.data.message.id }).first()).delivery;
    await post(failed, '20002');
    assert.strictEqual(await delivery(), null, 'another shop\'s number changes nothing');
    await post(failed);
    assert.strictEqual(await delivery(), 'failed');

    const before = sent.length;
    await write('251911000001', 'Thank you');
    await quiet();
    assert.strictEqual(sent.length, before, 'the AI is paused after the owner\'s reply');
  });

  await t.test('refusals are explained and nothing is stored', async () => {
    const conv = await chat('251911000001');
    const count = (await messages('251911000001')).length;
    for (const [code, status] of [[131047, 409], [130429, 429], [190, 503], [999, 502]]) {
      meta = refuse(code);
      assert.strictEqual((await api('POST', `/conversations/${conv.id}/reply`, { content: 'x' })).status, status, String(code));
    }
    assert.strictEqual((await messages('251911000001')).length, count);
    meta = () => { throw new Error('offline'); };
    const res = await api('POST', `/conversations/${conv.id}/reply`, { content: 'x' });
    assert.match(res.body.data.warning, /WhatsApp did not confirm/);
    meta = null;
  });

  await t.test('drafts wait for the owner', async () => {
    await db('businesses').where({ id: owner.business.id }).update({ ai_draft_channels: ['whatsapp'] });
    const before = sent.length;
    await write('251911000003', 'Hello');
    await until(async () => (await chat('251911000003'))?.ai_draft, 'a draft');
    assert.strictEqual(sent.length, before);
    const conv = await chat('251911000003');
    assert.strictEqual((await api('POST', `/conversations/${conv.id}/draft`, { message_id: conv.ai_draft_for })).status, 201);
    assert.strictEqual(sent.at(-1).text.body, 'Hi!');
    await db('businesses').where({ id: owner.business.id }).update({ ai_draft_channels: [] });
  });

  await t.test('no replies after 24 hours or once the number is gone', async () => {
    const conv = await chat('251911000003');
    const problem = async () => (await api('GET', `/conversations/${conv.id}`)).body.data.reply_problem;
    assert.strictEqual(await problem(), null);
    await db('messages').where({ conversation_id: conv.id }).update({ created_at: db.raw("now() - interval '25 hours'") });
    assert.match(await problem(), /24 hours/);
    const before = sent.length;
    assert.strictEqual((await api('POST', `/conversations/${conv.id}/reply`, { content: 'x' })).status, 409);
    await db('channel_connections').where({ external_id: '10001' }).del();
    assert.match(await problem(), /not connected/);
    assert.strictEqual(sent.length, before);
  });
});
