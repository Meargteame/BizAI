const test = require('node:test');
const assert = require('node:assert');
const { execFile } = require('node:child_process');
const path = require('node:path');
const { startTestApp, aiReply, BACKEND, SRC } = require('../helpers/testApp');

const COST = 0.000111; // aiReply: 120 × $0.30/M + 30 × $2.50/M

test('Each business has its own daily AI budget', async (t) => {
  // A call reserves a little over $0.005, so $0.02 leaves room for three at once.
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', LLM_TIMEOUT_MS: '300', AI_DAILY_BUDGET_USD: '0.02' } });
  t.after(() => app.close());
  const { request, db } = app;
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const chat = async (o) => (await request('POST', `/api/public/chat/${o.business.slug}`, { body: { message: 'Price?' } })).body.data;
  const used = async (o) => Number((await db('ai_daily_usage').where({ business_id: o.business.id }).first())?.cost_usd || 0);
  const setUsed = (o, cost_usd) => db('ai_daily_usage').where({ business_id: o.business.id }).update({ cost_usd });

  await t.test('parallel requests cannot pass the limit together', async () => {
    app.ai.handler = async () => { await new Promise((r) => setTimeout(r, 150)); return aiReply('ok'); };
    const results = await Promise.all(Array.from({ length: 12 }, () => chat(first)));
    const ok = results.filter((r) => r.ai_status === 'ok').length;
    assert.strictEqual(app.ai.calls.length, ok);
    assert.ok(ok >= 1 && ok <= 3, `${ok} calls went through`);
    assert.strictEqual(results.filter((r) => r.ai_status === 'limited').length, 12 - ok);
    assert.strictEqual(await used(first), Number((ok * COST).toFixed(6)), 'settled to the real cost');
  });

  await t.test('at the limit nobody is charged, and everyone is told the truth', async () => {
    app.ai.handler = () => aiReply('ok');
    await setUsed(first, 0.02);
    const calls = app.ai.calls.length;

    const reply = await chat(first);
    assert.strictEqual(reply.ai_status, 'limited');
    assert.match(reply.reply, /can't answer automatically/);
    assert.strictEqual(reply.capture_lead, true);

    for (const [route, body] of [
      ['/api/ai/chat', { message: 'Hello' }],
      ['/api/ai/generate-promotion', { details: 'Sale' }],
    ]) {
      const res = await request('POST', route, { token: first.token, body });
      assert.strictEqual(res.status, 429, `${route} ${res.text}`);
      assert.strictEqual(res.body.code, 'ai_limit');
    }
    const sim = await request('POST', '/api/integrations/simulate', {
      token: first.token, body: { channel: 'telegram', customer_handle: '@a', message: 'Hi' },
    });
    assert.strictEqual(sim.body.data.ai_status, 'limited');
    assert.strictEqual(app.ai.calls.length, calls, 'the provider was not called');

    const { daily_budget } = (await request('GET', '/api/integrations/status', { token: first.token })).body.data.ai;
    assert.deepStrictEqual(daily_budget, { limit_usd: 0.02, used_usd: 0.02 });
  });

  await t.test('another business is unaffected', async () => {
    assert.strictEqual((await chat(second)).ai_status, 'ok');
    assert.strictEqual(await used(second), COST);
  });

  await t.test('a new day starts from zero', async () => {
    await db('ai_daily_usage').where({ business_id: first.business.id }).update({ day: db.raw('day - 1') });
    assert.strictEqual((await chat(first)).ai_status, 'ok');
  });

  await t.test('a refused call is free; a timeout keeps the reserved amount', async () => {
    await setUsed(second, 0);
    app.ai.handler = () => new Response('{}', { status: 500 });
    assert.strictEqual((await chat(second)).ai_status, 'error');
    assert.strictEqual(await used(second), 0);

    app.ai.handler = ({ signal }) => new Promise((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); });
    assert.strictEqual((await chat(second)).ai_status, 'error');
    assert.ok(await used(second) > 0.005);
  });

  await t.test('a reply without a token count keeps the reserved amount', async () => {
    await setUsed(second, 0);
    app.ai.handler = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }));
    assert.strictEqual((await chat(second)).ai_status, 'ok');
    assert.ok(await used(second) > 0.005);
  });
});

test('A broken budget setting falls back to a limit, never to unlimited', async () => {
  const read = (AI_DAILY_BUDGET_USD) => new Promise((resolve, reject) => {
    execFile(process.execPath, ['-e', `process.stdout.write('B=' + require(${JSON.stringify(path.join(SRC, 'config.js'))}).aiDailyBudgetUsd)`],
      { cwd: BACKEND, env: { ...process.env, NODE_ENV: 'test', AI_DAILY_BUDGET_USD } },
      (err, stdout) => (err ? reject(err) : resolve(stdout.match(/B=(.*)$/)[1])));
  });
  const values = ['', 'abc', '-5', 'Infinity', '0', '2.5'];
  assert.deepStrictEqual(await Promise.all(values.map(read)), ['1', '1', '1', '1', '0', '2.5']);
});
