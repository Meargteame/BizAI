const test = require('node:test');
const assert = require('node:assert');
const { execFile } = require('node:child_process');
const path = require('node:path');
const { startTestApp, aiReply, BACKEND, SRC } = require('../helpers/testApp');

test('AI enabled: only real model output counts as an answer', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'test-key-123', LLM_MODEL: 'gemini-3.5-flash-lite', LLM_TIMEOUT_MS: '300' } });
  t.after(() => app.close());
  const { request, db } = app;
  const owner = await app.createOwner('owner');
  const slug = owner.business.slug;
  const O = (method, route, body) => request(method, route, { token: owner.token, body });
  const chat = (message, conversation_id) => request('POST', `/api/public/chat/${slug}`, { body: { message, conversation_id } });
  const roles = async (id) => (await db('messages').where({ conversation_id: id }).orderBy('created_at')).map((m) => m.role);
  const usage = async () => db('ai_generations');

  await t.test('a successful reply is passed through, stored and costed', async () => {
    app.ai.handler = () => aiReply('Real model text');
    const { data } = (await chat('Price?')).body;
    assert.strictEqual(data.ai_status, 'ok');
    assert.strictEqual(data.reply, 'Real model text');
    assert.deepStrictEqual(await roles(data.conversation_id), ['user', 'assistant']);

    const [row, ...rest] = await usage();
    assert.strictEqual(rest.length, 0);
    assert.strictEqual(row.input_tokens, 120);
    assert.strictEqual(row.output_tokens, 30);
    assert.strictEqual(Number(row.estimated_cost), 0.000111); // 120 × $0.30/M + 30 × $2.50/M
  });

  await t.test('the configured model is called and the key stays out of the URL', () => {
    const call = app.ai.calls.at(-1);
    assert.ok(call.url.includes('/models/gemini-3.5-flash-lite:generateContent'));
    assert.ok(!call.url.includes('test-key-123'));
    assert.strictEqual(call.headers['x-goog-api-key'], 'test-key-123');
  });

  const failures = {
    'provider error': () => new Response('{"error":"x"}', { status: 404 }),
    'network failure': () => { throw new TypeError('fetch failed'); },
    'blocked or empty response': () => new Response(JSON.stringify({ candidates: [{ finishReason: 'SAFETY' }] })),
    'timeout': ({ signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }),
  };
  for (const [label, handler] of Object.entries(failures)) {
    await t.test(`${label}: reported as a failure everywhere`, async () => {
      app.ai.handler = handler;
      const before = (await usage()).length;
      const conversations = (await db('conversations')).length;

      const { data } = (await chat('Price?')).body;
      assert.strictEqual(data.ai_status, 'error');
      assert.match(data.reply, /can't answer automatically/);
      assert.strictEqual(data.capture_lead, true);
      assert.deepStrictEqual(await roles(data.conversation_id), ['user', 'system']);

      const res = await O('POST', '/api/ai/chat', { message: 'Hello' });
      assert.strictEqual(res.status, 502);
      assert.strictEqual(res.body.code, 'ai_error');
      assert.strictEqual((await db('conversations')).length, conversations + 1, 'a failed owner chat leaves nothing behind');
      assert.strictEqual((await usage()).length, before, 'failures are not recorded as usage');
    });
  }

  await t.test('long chats send the newest messages, without notices', async () => {
    app.ai.handler = () => aiReply('ok');
    const id = (await chat('message-0')).body.data.conversation_id;
    await db('messages').insert(Array.from({ length: 30 }, (_, i) => ({
      conversation_id: id, role: i % 2 ? 'assistant' : 'user', content: `message-${i + 1}`, created_at: new Date(Date.now() + (i + 1) * 1000),
    })));
    await db('messages').insert({ conversation_id: id, role: 'system', content: 'NOTICE', created_at: new Date(Date.now() + 60000) });
    await chat('latest question', id);
    const sent = app.ai.calls.at(-1).body.contents.map((c) => c.parts[0].text);
    assert.strictEqual(sent.at(-1), 'latest question');
    assert.strictEqual(sent.at(-2), 'message-30');
    assert.ok(!sent.includes('message-0'));
    assert.ok(!sent.includes('NOTICE'));
    assert.strictEqual(app.ai.calls.at(-1).body.contents[0].role, 'user');
  });

  await t.test('without a configured proxy, a faked address is ignored', async () => {
    await db('ai_visitor_usage').del();
    app.ai.handler = () => aiReply('ok');
    for (const ip of ['1.1.1.1', '2.2.2.2']) {
      await request('POST', `/api/public/chat/${slug}`, { body: { message: 'Hi' }, headers: { 'X-Forwarded-For': ip } });
    }
    assert.strictEqual((await db('ai_visitor_usage')).length, 1);
  });

  await t.test('the fabricated grounding score endpoint is gone', async () => {
    assert.strictEqual((await O('POST', '/api/ai/grounding-test', { query: 'price' })).status, 404);
  });
});

test('Model selection never uses a retired default', async () => {
  const model = (LLM_MODEL) => new Promise((resolve, reject) => {
    execFile(process.execPath, ['-e', `process.stdout.write('MODEL=' + require(${JSON.stringify(path.join(SRC, 'config.js'))}).llmModel)`],
      { cwd: BACKEND, env: { ...process.env, NODE_ENV: 'test', LLM_MODEL } },
      (err, stdout, stderr) => (err ? reject(err) : resolve({ model: stdout.match(/MODEL=(.*)$/)[1], stderr })));
  });
  const [unset, retired, custom] = await Promise.all([model(''), model('gemini-2.0-flash'), model('gemini-3.6-flash')]);
  assert.strictEqual(unset.model, 'gemini-3.5-flash-lite');
  assert.strictEqual(retired.model, 'gemini-3.5-flash-lite');
  assert.match(retired.stderr, /has been shut down/);
  assert.strictEqual(custom.model, 'gemini-3.6-flash');
});
