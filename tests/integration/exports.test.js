/** A copy of one customer's data, and the orders as a spreadsheet. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Downloads for the shop', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { db, request } = app;
  const shop = await app.createOwner('shop');
  const other = await app.createOwner('other');
  const business_id = shop.business.id;
  const get = async (route, who = shop) => {
    const res = await fetch(`${app.url}/api${route}`, { headers: { Authorization: `Bearer ${who.token}` } });
    return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) };
  };

  const [customer] = await db('customers').insert({ business_id, name: 'Sara', phone: '+251911223344' }).returning('*');
  const [stranger] = await db('customers').insert({ business_id, name: 'Hana', phone: '0922' }).returning('*');
  const chat = async (customer_id) => (await db('conversations').insert({ business_id, customer_id, channel: 'web_widget', title: 'Chat', is_public: true }).returning('*'))[0];
  const first = await chat(customer.id);
  const second = await chat(customer.id);
  const theirs = await chat(stranger.id);
  await db('messages').insert([
    { conversation_id: first.id, role: 'user', content: 'ሰላም, how much are the shoes?', about: 'Came from the product: Red shoes' },
    { conversation_id: second.id, role: 'assistant', content: '1500 ETB' },
    { conversation_id: theirs.id, role: 'user', content: 'Only Hana wrote this' },
  ]);
  const order = async (number, more) => (await db('orders').insert({ business_id, number, channel: 'web_widget', currency: 'ETB', status: 'new', total: 3000, ...more }).returning('*'))[0];
  const saras = await order(1, { customer_id: customer.id, conversation_id: first.id, customer_name: '=HYPERLINK("http://bad.example")', phone: '+251911223344', address: 'Bole, "Edna" Mall', payment_ref: 'FT2701ABC' });
  await db('order_items').insert({ order_id: saras.id, name: 'Shoes', quantity: 2, price: 1500 });
  await order(2, { customer_id: stranger.id, conversation_id: theirs.id, customer_name: 'Hana' });
  await db('appointments').insert({ business_id, customer_id: customer.id, service: 'Haircut', date: '2027-03-05', start_time: '10:00', status: 'pending' });
  await db('leads').insert({ business_id, name: 'Sara', phone: '+251911223344', interest: 'Boots' }); // typed by the owner

  await t.test('one customer, with everything that deleting them would remove', async () => {
    const res = await get(`/conversations/${second.id}/export`);
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /attachment/);
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');
    const text = res.bytes.toString('utf8');
    for (const part of ['Name: Sara', 'Phone: +251911223344', 'how much are the shoes?', 'ሰላም', '(Came from the product: Red shoes)', 'Shop (AI): 1500 ETB', '2 × Shoes', 'Total: 3000 ETB', 'Transaction number: FT2701ABC', '2027-03-05 10:00, pending', 'Interest: Boots']) assert.ok(text.includes(part), `${part} in:\n${text}`);
    assert.ok(!text.includes('Hana'), text);
  });

  await t.test('the orders as a spreadsheet, in which no customer can put a formula', async () => {
    const res = await get('/orders/export');
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.deepStrictEqual([...res.bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
    const [head, one, two] = res.bytes.subarray(3).toString('utf8').split('\r\n');
    assert.match(head, /^Order,Date,Status,Paid on,Transaction number,Customer,Phone/);
    assert.ok(one.includes(',FT2701ABC,'), one);
    assert.ok(one.includes('"\t=HYPERLINK(""http://bad.example"")"'), one);
    assert.ok(one.includes('"\t+251911223344"') && one.includes('"Bole, ""Edna"" Mall"') && one.includes('2 × Shoes'), one);
    assert.match(two, /^2,.*Hana/);
  });

  await t.test('only the owner, and only of their own shop', async () => {
    assert.strictEqual((await get(`/conversations/${first.id}/export`, other)).status, 404);
    assert.strictEqual((await get('/conversations/nothing/export')).status, 404);
    assert.ok(!(await get('/orders/export', other)).bytes.toString('utf8').includes('Hana'));
    assert.strictEqual((await request('GET', '/api/orders/export')).status, 401);
    await db('business_members').where({ business_id }).update({ role: 'helper' });
    assert.strictEqual((await get('/orders/export')).status, 403);
    assert.strictEqual((await get(`/conversations/${first.id}/export`)).status, 403);
  });
});
