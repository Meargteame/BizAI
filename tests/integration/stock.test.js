/** How many are left: counted down by confirmed orders, so that nobody buys what is gone. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp } from '../helpers/testApp.js';

test('Stock', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { request, db } = app;
  const shop = await app.createOwner('stock');
  const { id: business_id, slug } = shop.business;
  const api = (method, route, body) => request(method, `/api${route}`, { token: shop.token, body });
  const add = async (body, stock) => (await api('POST', '/products', { ...body, stock })).body.data;
  const row = (product) => db('products').where({ id: product.id }).first('stock', 'is_available');
  const size = (id) => db('product_options').where({ id }).first('stock', 'is_available');
  const form = (...items) => request('POST', `/api/public/shop/${slug}/order`, { body: {
    name: 'Sara', phone: '0911223344', conversation_id: crypto.randomUUID(), items: items.map(([product, quantity, option]) => ({ product_id: product.id, quantity, option_id: option })),
  } });
  const place = async (...items) => {
    const res = await form(...items);
    assert.strictEqual(res.status, 201, res.text);
    return (await db('orders').where({ business_id, number: res.body.data.number }).first()).id;
  };
  const act = (id, action) => api('POST', `/orders/${id}/status`, { action });
  const shown = async (product) => (await request('GET', `/api/public/business/${slug}`)).body.data.products.find((p) => p.id === product.id);

  const cup = await add({ name: 'Cup', price: 100 }, 3);
  const plate = await add({ name: 'Plate', price: 200 });
  const shoes = await add({ name: 'Shoes', price: 1500 }, 1); // its sizes count, not this
  const saved = (await api('PUT', `/products/${shoes.id}`, { options: [{ name: '38', stock: 2 }, { name: '39', stock: 20 }, { name: '40' }] })).body.data;
  const [s38, s39, s40] = saved.options.map((o) => o.id);

  await t.test('customers see the number only when there are few', async () => {
    assert.strictEqual((await shown(cup)).left, 3);
    assert.strictEqual((await shown(plate)).left, null);
    const page = await shown(shoes);
    assert.deepStrictEqual([page.left, page.options.map((o) => o.left)], [null, [2, null, null]]);
    assert.ok(!('stock' in page) && !('stock' in page.options[0]), 'the whole stock stays private');
    const { buildBusinessContext } = await import('#server/services/ai.js');
    const context = await buildBusinessContext(business_id);
    assert.match(context, /Cup — 100 ETB \(only 3 left\)/);
    assert.match(context, /Options: 38 \(only 2 left\), 39, 40/);
  });

  await t.test('nobody can order more than there are', async () => {
    const res = await form([cup, 4]);
    assert.deepStrictEqual([res.status, res.body.error], [409, 'Only 3 left of Cup.']);
    assert.strictEqual((await form([cup, 2], [cup, 2])).status, 409, 'also in two lines');
    assert.match((await form([shoes, 3, s38])).body.error, /Only 2 left of Shoes \(38\)/);
    assert.deepStrictEqual((await form([shoes, 30, s39])).body.error, 'There are not that many of Shoes (39). Please choose fewer.', 'a big number stays private');
    assert.strictEqual((await form([plate, 50])).status, 201, 'what is not counted has no limit');
  });

  await t.test('confirming takes them out and cancelling puts them back, once', async () => {
    const order = await place([cup, 3], [shoes, 1, s38], [shoes, 1, s40], [plate, 1]);
    assert.strictEqual((await row(cup)).stock, 3, 'an order that waits takes nothing');
    assert.strictEqual((await act(order, 'confirm')).status, 200);
    assert.deepStrictEqual(await row(cup), { stock: 0, is_available: false });
    assert.deepStrictEqual(await size(s38), { stock: 1, is_available: true });
    assert.deepStrictEqual(await size(s40), { stock: null, is_available: true });
    assert.strictEqual((await row(plate)).stock, null);
    assert.deepStrictEqual(await row(shoes), { stock: null, is_available: true }, 'the sizes count instead');
    assert.strictEqual(await shown(cup), undefined);
    assert.strictEqual((await act(order, 'confirm')).status, 409);

    assert.deepStrictEqual((await Promise.all([act(order, 'cancel'), act(order, 'cancel')])).map((r) => r.status).sort(), [200, 409]);
    assert.deepStrictEqual(await row(cup), { stock: 3, is_available: true });
    assert.strictEqual((await size(s38)).stock, 2);
    const waiting = await place([cup, 1]);
    await act(waiting, 'cancel');
    assert.strictEqual((await row(cup)).stock, 3, 'what was never taken is not put back');
  });

  await t.test('the last ones are sold once, also when two orders are confirmed together', async () => {
    const orders = [await place([plate, 1], [cup, 2]), await place([plate, 2], [cup, 3])];
    const results = await Promise.all(orders.map((id) => act(id, 'confirm')));
    assert.deepStrictEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.match(results.find((r) => r.status === 409).body.error, /needs \d × Cup, but you have \d/);
    const kept = await db('orders').whereIn('id', orders).orderBy('status').pluck('status');
    assert.deepStrictEqual(kept, ['confirmed', 'new'], 'the other one still waits');
  });

  await t.test('the owner corrects the sizes', async () => {
    const change = (...options) => api('PUT', `/products/${shoes.id}`, { options });
    await change({ id: s38, name: '38' }, { id: s39, name: '39', stock: 0, is_available: true }, { id: s40, name: '40', stock: '7' });
    assert.strictEqual((await size(s38)).stock, 2, 'a number that was not sent stays');
    assert.deepStrictEqual(await size(s39), { stock: 0, is_available: false });
    assert.strictEqual((await size(s40)).stock, 7);
    await change({ id: s38, name: '38', stock: '' }, { id: s39, name: '39', stock: 4, is_available: true });
    assert.deepStrictEqual([await size(s38), await size(s39)], [{ stock: null, is_available: true }, { stock: 4, is_available: true }]);
    for (const stock of [-1, 1.5, 'many', 100000]) assert.strictEqual((await change({ id: s38, name: '38', stock })).status, 422, String(stock));
  });

  await t.test('an order from before the sizes were changed still counts right', async () => {
    const shirt = await add({ name: 'Shirt', price: 400 }, 1);
    const before = await place([shirt, 1]);
    const change = async (...options) => (await api('PUT', `/products/${shirt.id}`, { options })).body.data.options;
    const [m] = await change({ name: 'M', stock: 5 });
    await act(before, 'confirm');
    assert.deepStrictEqual([await row(shirt), (await size(m.id)).stock], [{ stock: null, is_available: true }, 5]);
    const waiting = await place([shirt, 2, m.id]);
    const [again] = await change({ name: ' m ', stock: 2 }); // removed and typed in again
    assert.strictEqual(again.id, m.id);
    await act(waiting, 'confirm');
    assert.deepStrictEqual(await size(m.id), { stock: 0, is_available: false });
  });

  await t.test('changing a product while its orders are confirmed blocks nobody', async () => {
    const coat = await add({ name: 'Coat', price: 900 });
    const sizes = (await api('PUT', `/products/${coat.id}`, { options: [{ name: 'S', stock: 50 }, { name: 'L', stock: 50 }] })).body.data.options;
    const [s, l] = sizes.map((o) => o.id);
    const orders = [];
    for (let i = 0; i < 5; i++) orders.push(await place([coat, 1, l], [coat, 1, s]));
    const results = await Promise.all(orders.flatMap((id, i) => [act(id, 'confirm'), api('PUT', `/products/${coat.id}`, { options: [{ id: s, name: 'S' }, { id: l, name: 'L' }, { name: `New ${i}` }] })]));
    assert.deepStrictEqual([...new Set(results.map((r) => r.status))], [200]);
    assert.deepStrictEqual([(await size(s)).stock, (await size(l)).stock], [45, 45]);
  });

  await t.test('the owner corrects the number of a product', async () => {
    const change = async (body) => { assert.strictEqual((await api('PUT', `/products/${plate.id}`, body)).status, 200); return row(plate); };
    assert.deepStrictEqual(await change({ stock: '4' }), { stock: 4, is_available: true });
    assert.deepStrictEqual(await change({ description: 'White' }), { stock: 4, is_available: true });
    assert.deepStrictEqual(await change({ stock: 0 }), { stock: 0, is_available: false });
    assert.deepStrictEqual(await change({ is_available: true }), { stock: 0, is_available: false }, 'an old form cannot offer what is gone');
    assert.deepStrictEqual(await change({ stock: null, is_available: true }), { stock: null, is_available: true });
    assert.strictEqual((await api('PUT', `/products/${plate.id}`, { stock: -1 })).status, 422);
    assert.strictEqual((await api('POST', '/products', { name: 'Bad', stock: 'many' })).status, 422);
    assert.deepStrictEqual(await row(await add({ name: 'Gone', price: 5 }, 0)), { stock: 0, is_available: false });
  });

  await t.test('a post that offers it again ends "sold out"', async () => {
    await db('products').where({ id: cup.id }).update({ stock: 0, is_available: false });
    const { saveProducts } = await import('#server/services/productSave.js');
    await db.transaction((trx) => saveProducts(trx, business_id, [{ name: 'Cup', price: 100, currency: 'ETB', is_available: true }]));
    assert.deepStrictEqual(await row(cup), { stock: null, is_available: true });
    await db('products').where({ id: cup.id }).update({ stock: 3, is_available: false }); // sold elsewhere, as a post said
    await db.transaction((trx) => saveProducts(trx, business_id, [{ name: 'Cup', price: 100, currency: 'ETB', is_available: true }]));
    assert.strictEqual((await row(cup)).stock, null);
    await db('products').where({ id: cup.id }).update({ stock: 3 });
    await db.transaction((trx) => saveProducts(trx, business_id, [{ name: 'Cup', price: 120, currency: 'ETB', is_available: true }]));
    assert.strictEqual((await row(cup)).stock, 3, 'a new price changes no number');
  });
});
