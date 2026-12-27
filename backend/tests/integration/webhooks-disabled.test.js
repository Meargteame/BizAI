const test = require('node:test');
const assert = require('node:assert');
const { startTestApp } = require('../helpers/testApp');

test('Webhooks stay closed when no secret is configured', async (t) => {
  const app = await startTestApp({ env: { CHANNEL_WEBHOOK_SECRET: '', WHATSAPP_APP_SECRET: '', WHATSAPP_VERIFY_TOKEN: '' } });
  t.after(() => app.close());
  const owner = await app.createOwner('owner');
  const id = owner.business.id;

  for (const [method, route] of [
    ['POST', `/api/integrations/telegram/webhook?business_id=${id}`],
    ['POST', `/api/integrations/whatsapp/webhook?business_id=${id}`],
    ['GET', '/api/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=&hub.challenge=1'],
  ]) {
    const res = await app.request(method, route, { body: method === 'POST' ? { update_id: 1 } : undefined });
    assert.strictEqual(res.status, 503, route);
  }
  assert.strictEqual((await app.db('leads')).length, 0);
});
