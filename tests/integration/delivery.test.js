/** Delivery prices by area: the shop's list sets them, never the customer. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import { startTestApp } from '../helpers/testApp.js';

test('Delivery areas', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { request, db } = app;
  const shop = await app.createOwner('delivery');
  const { id: business_id, slug } = shop.business;
  const api = (method, route, body) => request(method, `/api${route}`, { token: shop.token, body });
  const save = (delivery_areas) => api('PUT', '/business', { delivery_areas });
  const cup = (await api('POST', '/products', { name: 'Cup', price: 100 })).body.data;
  const chat = crypto.randomUUID();
  const form = (more, conversation_id = crypto.randomUUID()) => request('POST', `/api/public/shop/${slug}/order`, { body: {
    name: 'Sara', phone: '0911223344', conversation_id, items: [{ product_id: cup.id, quantity: 2 }], ...more,
  } });
  const order = async (res) => {
    assert.strictEqual(res.status, 201, res.text);
    const row = await db('orders').where({ business_id, number: res.body.data.number }).first();
    return { ...row, fee: Number(row.delivery_fee), sum: Number(row.total) };
  };

  await t.test('the owner writes the list', async () => {
    const res = await save([{ name: '  Bole ', price: '150' }, { name: '', price: '' }, { name: 'Kality', price: 0 }]);
    assert.deepStrictEqual(res.body.data.delivery_areas, [{ name: 'Bole', price: 150 }, { name: 'Kality', price: 0 }]);
    for (const wrong of ['x', null, [{ name: 'Bole' }], [{ price: 5 }], [{ name: 'A', price: -1 }], [{ name: 'A', price: 'much' }],
      [{ name: 'A', price: 1 }, { name: ' a', price: 2 }], [{ name: 'x'.repeat(101), price: 1 }], Array.from({ length: 41 }, (_, i) => ({ name: `a${i}`, price: 1 }))]) {
      assert.strictEqual((await save(wrong)).status, 422, JSON.stringify(wrong)?.slice(0, 60));
    }
    assert.strictEqual((await db('businesses').where({ id: business_id }).first()).delivery_areas.length, 2);
  });

  await t.test('the price of the chosen area is added, whatever the customer sends', async () => {
    const o = await order(await form({ area: 'bole', delivery_fee: 1, price: 1 }, chat));
    assert.deepStrictEqual([o.delivery_area, o.fee, o.sum], ['Bole', 150, 350]);
    const free = await order(await form({ area: 'Kality' }));
    assert.deepStrictEqual([free.delivery_area, free.fee, free.sum], ['Kality', 0, 200]);
    const none = await order(await form({}));
    assert.deepStrictEqual([none.delivery_area, none.fee, none.sum], [null, 0, 200]);
    const res = await form({ area: 'Mars' });
    assert.deepStrictEqual([res.status, res.body.error], [422, 'There is no delivery area "Mars". The areas are: Bole, Kality.']);
    const messages = await db('messages').where({ conversation_id: chat, role: 'system' }).pluck('content');
    assert.match(messages.at(-1), /Delivery \(Bole\): 150 ETB\nTotal: 350 ETB/);
  });

  await t.test('a price the owner corrected stays while the area is the same', async () => {
    const { placeOrder, readItems } = await import('#server/services/orders.js');
    const business = await db('businesses').where({ id: business_id }).first();
    const conv = await db('conversations').where({ id: chat }).first();
    const lines = await readItems(business, [{ product_id: cup.id, quantity: 3 }]);
    const again = async (details) => (await placeOrder(business, conv, lines, details, { replace: true })).order;
    const first = await db('orders').where({ business_id, conversation_id: chat }).first();
    assert.strictEqual((await api('PUT', `/orders/${first.id}`, { delivery_fee: 120 })).status, 200);
    let o = await again({ address: 'Behind the church' });
    assert.deepStrictEqual([o.delivery_area, Number(o.delivery_fee), Number(o.total)], ['Bole', 120, 420]);
    o = await again({ area: 'Bole' });
    assert.strictEqual(Number(o.delivery_fee), 120);
    o = await again({ area: 'Kality' });
    assert.deepStrictEqual([o.delivery_area, Number(o.delivery_fee), Number(o.total)], ['Kality', 0, 300]);
  });

  await t.test('another address or other money does not keep the area price', async () => {
    const { placeOrder, readItems, customerText } = await import('#server/services/orders.js');
    const business = await db('businesses').where({ id: business_id }).first();
    const conv = await db('conversations').where({ id: chat }).first();
    const lamp = (await api('POST', '/products', { name: 'Lamp', price: 20, currency: 'USD' })).body.data;
    const again = async (product, details, quantity = 1) => (await placeOrder(business, conv, await readItems(business, [{ product_id: product.id, quantity }]), details, { replace: true })).order;
    const of = (o) => [o.delivery_area, Number(o.delivery_fee), Number(o.total), o.currency];

    assert.deepStrictEqual(of(await again(cup, { area: 'Bole', address: 'Behind the church' })), ['Bole', 150, 250, 'ETB']);
    assert.deepStrictEqual(of(await again(cup, { address: 'behind the church ' }, 2)), ['Bole', 150, 350, 'ETB']);
    assert.deepStrictEqual(of(await again(cup, { address: 'Behind the church, blue gate' })), ['Bole', 150, 250, 'ETB']);
    assert.deepStrictEqual(of(await again(cup, { address: 'Near the airport' })), [null, 0, 100, 'ETB']);
    const typed = await db('orders').where({ business_id, conversation_id: chat }).first();
    await api('PUT', `/orders/${typed.id}`, { delivery_fee: 200 });
    assert.deepStrictEqual(of(await again(cup, { area: 'none' }, 2)), [null, 200, 400, 'ETB']);
    await again(cup, { area: 'Bole' });
    assert.deepStrictEqual(of(await again(cup, { area: 'None' })), [null, 0, 100, 'ETB']);

    await again(cup, { area: 'Bole' });
    const dollars = await again(lamp, {});
    assert.deepStrictEqual(of(dollars), ['Bole', 0, 20, 'USD']);
    assert.match(await customerText(business, dollars, 'placed', 'en'), /Delivery \(Bole\): the shop tells you the price\nTotal \(without delivery\): 20 USD/);
    const { describeOrder } = await import('#server/services/orders.js');
    assert.match(describeOrder(dollars, business), /The total is without delivery/);
    const freeArea = await again(lamp, { area: 'Kality' }, 2);
    assert.doesNotMatch(await customerText(business, freeArea, 'placed', 'en'), /without delivery/);
    await again(lamp, { area: 'Bole' });
    assert.deepStrictEqual(of(await again(cup, {})), ['Bole', 150, 250, 'ETB']);
    const byForm = await order(await request('POST', `/api/public/shop/${slug}/order`, { body: { name: 'Sara', phone: '0911223344', conversation_id: crypto.randomUUID(), area: 'Bole', items: [{ product_id: lamp.id }] } }));
    assert.deepStrictEqual([byForm.delivery_area, byForm.fee, byForm.sum, byForm.currency], ['Bole', 0, 20, 'USD']);
  });

  await t.test('return terms are shown to customers and known to the AI', async () => {
    assert.strictEqual((await api('PUT', '/business', { return_info: 'x'.repeat(1001) })).status, 422);
    await api('PUT', '/business', { return_info: '  Return within 7 days. We take 50 Birr. ' });
    const page = (await request('GET', `/api/public/business/${slug}`)).body.data.business;
    assert.strictEqual(page.return_info, 'Return within 7 days. We take 50 Birr.');
    const { buildBusinessContext, factsOf, loadShop } = await import('#server/services/ai.js');
    const { findWrongAmounts } = await import('#server/services/priceCheck.js');
    assert.match(await buildBusinessContext(business_id), /Returns and refunds: Return within 7 days/);
    assert.deepStrictEqual(findWrongAmounts('For a return we take 50 Birr.', factsOf(await loadShop(business_id))), []);
  });

  await t.test('the AI knows the prices, and may say them', async () => {
    const { buildBusinessContext, factsOf, loadShop } = await import('#server/services/ai.js');
    const { findWrongAmounts } = await import('#server/services/priceCheck.js');
    assert.match(await buildBusinessContext(business_id), /Delivery to Bole: 150 ETB\nDelivery to Kality: 0 ETB/);
    const facts = factsOf(await loadShop(business_id));
    assert.deepStrictEqual(findWrongAmounts('Delivery to Bole is 150 ETB.', facts), []);
    assert.deepStrictEqual(findWrongAmounts('2 x 100 = 200 ETB, plus 150 ETB delivery to Bole, 350 ETB in total.', facts), []);
    assert.strictEqual(findWrongAmounts('Delivery to Bole is 90 ETB.', facts).length, 1);
  });
});
