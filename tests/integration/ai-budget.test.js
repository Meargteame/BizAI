import test from 'node:test';
import assert from 'node:assert';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { startTestApp, aiReply, allAtOnce, ROOT } from '../helpers/testApp.js';

const COST = 0.000111; // aiReply: 120 × $0.30/M + 30 × $2.50/M

test('Each business has its own daily AI budget', async (t) => {
  // All chats here come from one visitor, who may use the whole budget. A call reserves a little over $0.005, so $0.02 leaves room for three at once.
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', LLM_TIMEOUT_MS: '300', AI_DAILY_BUDGET_USD: '0.02', AI_VISITOR_BUDGET_PERCENT: '100' } });
  t.after(() => app.close());
  const { request, db } = app;
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const chat = async (o) => (await request('POST', `/api/public/chat/${o.business.slug}`, { body: { message: 'Price?' } })).body.data;
  const used = async (o) => Number((await db('ai_daily_usage').where({ business_id: o.business.id }).first())?.cost_usd || 0);
  const setUsed = (o, cost_usd) => db('ai_daily_usage').where({ business_id: o.business.id }).update({ cost_usd });

  await t.test('parallel requests cannot pass the limit together', async () => {
    const results = await allAtOnce(app.ai, 12, () => chat(first));
    const ok = results.filter((r) => r.ai_status === 'ok').length;
    assert.strictEqual(app.ai.calls.length, ok);
    assert.strictEqual(ok, 3);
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
    assert.deepStrictEqual(daily_budget, { limit_usd: 0.02, used_usd: 0.02, visitor_percent: 100 });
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

test('Broken limit settings fall back to a limit, never to unlimited', async () => {
  // One process reads every case, reloading only the config each time.
  const cases = [
    ['AI_DAILY_BUDGET_USD', 'aiDailyBudgetUsd', { '': 1, abc: 1, '-5': 1, Infinity: 1, 0: 0, 2.5: 2.5 }],
    ['AI_VISITOR_BUDGET_PERCENT', 'aiVisitorBudgetPercent', { '': 20, abc: 20, '-5': 20, 0: 20, 101: 20, 100: 100, 35: 35 }],
    ['PUBLIC_URL', 'publicUrl', {
      '': '', 'http://a.example': '', nonsense: '', 'https://a.example': 'https://a.example', 'https://a.example/x/': 'https://a.example',
    }],
    ['TRUST_PROXY_HOPS', 'trustProxyHops', { '': 0, true: 0, '-1': 0, 1.5: 0, 99: 0, 0: 0, 2: 2 }],
  ];
  const script = `
    const file = ${JSON.stringify(pathToFileURL(path.join(ROOT, 'src', 'server', 'config.js')))};
    const cases = ${JSON.stringify(cases)};
    const out = [];
    let copy = 0;
    for (const [name, key, values] of cases) {
      const read = [];
      for (const value of Object.keys(values)) {
        process.env[name] = value;
        read.push([value, (await import(file + '?' + copy++)).default[key]]); // a new address loads it again
        process.env[name] = '';
      }
      out.push(read);
    }
    process.stdout.write('OUT=' + JSON.stringify(out));`;
  const stdout = await new Promise((resolve, reject) => {
    execFile(process.execPath, ['--input-type=module', '-e', script], { cwd: ROOT, env: { ...process.env, NODE_ENV: 'test' } },
      (err, out) => (err ? reject(err) : resolve(out)));
  });
  const read = JSON.parse(stdout.match(/OUT=(.*)$/)[1]);
  cases.forEach(([name, , values], i) => assert.deepStrictEqual(Object.fromEntries(read[i]), values, name));
});
