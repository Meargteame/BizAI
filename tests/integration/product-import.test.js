import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Adding products from a pasted text', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const owner = await app.createOwner('owner');
  const other = await app.createOwner('other');
  const post = (route, body, who = owner) => app.request('POST', `/api/products/${route}`, { token: who.token, body });
  const list = async (who = owner) => (await app.db('products').where({ business_id: who.business.id }).orderBy('name')).map((p) => [p.name, p.price && Number(p.price), p.is_available]);
  const item = (name, price, more) => ({ name, price, currency: 'ETB', is_available: true, ...more });

  await t.test('reading saves nothing and recognises what is there', async () => {
    await app.db('products').insert([{ business_id: owner.business.id, name: 'T-Shirt', price: 600 }, { business_id: other.business.id, name: 'Jeans', price: 1 }]);
    const { body } = await post('read', { text: 't-shirt - 650\nJeans 1850 birr' });
    assert.deepStrictEqual(body.data.map((p) => [p.name, p.price, p.existing && Number(p.existing.price)]), [['t-shirt', 650, 600], ['Jeans', 1850, null]]);
    assert.deepStrictEqual(await list(), [['T-Shirt', 600, true]]);
    assert.strictEqual((await post('read', { text: ' ' })).status, 422);
    assert.strictEqual((await post('read', { text: 'ሀ'.repeat(60001) })).status, 422);
    assert.strictEqual((await post('read', { text: 'ሀ'.repeat(60000) })).status, 200, 'the longest allowed text fits');
    assert.strictEqual((await app.request('POST', '/api/products/read', { body: { text: 'x' } })).status, 401);
  });

  await t.test('saving twice at once makes no copies, and other shops are untouched', async () => {
    const products = [item('t-shirt', 650), item('Jeans', 1850), item('Bag', null, { is_available: false })];
    const both = await Promise.all([post('import', { products }), post('import', { products })]);
    assert.deepStrictEqual(both.map((r) => r.body.data.added).sort(), [0, 2]);
    assert.deepStrictEqual(await list(), [['Bag', null, false], ['Jeans', 1850, true], ['T-Shirt', 650, true]]);
    assert.deepStrictEqual(await list(other), [['Jeans', 1, true]]);
  });

  await t.test('an unknown price does not remove the one that is there', async () => {
    await post('import', { products: [item('Jeans', null)] });
    assert.deepStrictEqual((await list())[1], ['Jeans', 1850, true]);
  });

  await t.test('one wrong product stops all of them', async () => {
    for (const bad of [item('', 5), item('X', -1), item('X', '5'), item('X', 1e12), item('X', 5, { currency: 'ABC' }), null]) {
      assert.strictEqual((await post('import', { products: [item('New', 5), bad] })).status, 422);
    }
    assert.strictEqual((await post('import', { products: [] })).status, 422);
    assert.strictEqual((await list()).length, 3);
  });
});
