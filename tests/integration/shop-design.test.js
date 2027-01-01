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

  await t.test('what the shop window says and shows', async () => {
    const set = (body) => app.request('PUT', '/api/business', { token, body });
    const see = async () => (await app.request('GET', `/api/public/business/${business.slug}`)).body.data.business;
    const add = async (as, name) => (await app.request('POST', '/api/products', { token: as, body: { name, price: 100 } })).body.data.id;
    const mine = await add(token, 'Cup');
    const other = await app.createOwner('otherdesign');
    const theirs = await add(other.token, 'Plate');

    let page = await see();
    assert.deepStrictEqual([page.shop_notice, page.shop_first_product, page.shop_hidden], [null, null, []]);
    assert.strictEqual((await set({ shop_notice: '  Free delivery\n over 2000 Birr ', shop_first_product: mine, shop_hidden: ['phone', 'phone', 'sold_out'] })).status, 200);
    page = await see();
    assert.deepStrictEqual([page.shop_notice, page.shop_first_product, page.shop_hidden], ['Free delivery over 2000 Birr', mine, ['phone', 'sold_out']]);

    for (const wrong of [
      { shop_notice: 'x'.repeat(161) }, { shop_notice: 5 }, { shop_notice: ['a'] },
      { shop_first_product: theirs }, { shop_first_product: 'cup' }, { shop_first_product: 5 }, { shop_first_product: '' },
      { shop_hidden: ['price'] }, { shop_hidden: 'phone' }, { shop_hidden: null }, { shop_hidden: [['phone']] },
    ]) assert.strictEqual((await set(wrong)).status, 422, JSON.stringify(wrong));
    assert.deepStrictEqual(await see(), page, 'a wrong value changes nothing');

    const { buildBusinessContext, factsOf, loadShop } = await import('../../src/server/services/ai.js');
    const { findWrongAmounts } = await import('../../src/server/services/priceCheck.js');
    const wrongIn = async (answer) => findWrongAmounts(answer, factsOf(await loadShop(business.id)));
    assert.match(await buildBusinessContext(business.id), /right now: Free delivery over 2000 Birr/);
    assert.deepStrictEqual(await wrongIn('Delivery is free over 2000 Birr.'), [], 'the AI may repeat the message');

    await set({ shop_notice: ' ', shop_first_product: null, shop_hidden: [] });
    assert.strictEqual((await wrongIn('Delivery is free over 2000 Birr.')).length, 1);
    page = await see();
    assert.deepStrictEqual([page.shop_notice, page.shop_first_product, page.shop_hidden], [null, null, []]);
  });
});
