import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('A short outage at the AI provider does not reach the customer', async (t) => {
  const app = await startTestApp({ realServer: false, env: { LLM_API_KEY: 'k' } });
  t.after(() => app.close());
  const owner = await app.createOwner('owner');
  const ask = async (...answers) => {
    app.ai.calls.length = 0;
    app.ai.handler = () => answers.shift()();
    return (await app.request('POST', `/api/public/chat/${owner.business.slug}`, { body: { message: 'Hello' } })).body.data;
  };
  const busy = () => new Response('{}', { status: 503 });
  const dropped = () => { throw new TypeError('fetch failed'); };

  assert.strictEqual((await ask(busy, () => aiReply('Hi!'))).reply, 'Hi!');
  assert.strictEqual((await ask(dropped, () => aiReply('Hi!'))).reply, 'Hi!');
  assert.strictEqual((await ask(busy, busy)).ai_status, 'error');
  assert.strictEqual(app.ai.calls.length, 2, 'it tries only once more');
  assert.strictEqual((await ask(() => new Response('{}', { status: 400 }))).ai_status, 'error');
  assert.strictEqual(app.ai.calls.length, 1, 'a refusal is final');
});
