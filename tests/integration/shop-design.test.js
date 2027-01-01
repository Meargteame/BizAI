/** The look of the shop window that a seller chooses. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Shop design', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { token, business } = await app.createOwner('design');
  const choose = (shop_template) => app.request('PUT', '/api/business', { token, body: { shop_template } });
  const shown = async () => (await app.request('GET', `/api/public/business/${business.slug}`)).body.data.business.shop_template;

  assert.strictEqual(await shown(), 'pop');
  assert.strictEqual((await choose('night')).status, 200);
  assert.strictEqual(await shown(), 'night');
  for (const wrong of ['nothing', '', null, 5, ['pop']]) assert.strictEqual((await choose(wrong)).status, 422);
  await app.request('PUT', '/api/business', { token, body: { location: 'Bole' } });
  assert.strictEqual(await shown(), 'night', 'other settings leave it alone');
});
