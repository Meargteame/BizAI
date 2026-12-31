import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Business usernames', async (t) => {
  const app = await startTestApp();
  t.after(() => app.close());
  const { request, db } = app;
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');
  const change = (owner, username) => request('PUT', '/api/business/username', { token: owner.token, body: { username } });
  const nameAt = async (slug) => (await request('GET', `/api/public/business/${slug}`)).body.data?.business.name;

  await t.test('a new shop gets its own name, or a longer one when that is taken', async () => {
    assert.strictEqual(first.business.slug, 'first-shop');
    assert.match((await app.createOwner('first')).business.slug, /^first-shop-[0-9a-f]{6}$/);
    assert.match((await app.createOwner('\u1261\u1293')).business.slug, /^shop$|^shop-[0-9a-f]{6}$/);
  });

  await t.test('the owner changes it, and old links still work', async () => {
    const chat = (await request('POST', '/api/public/chat/first-shop', { body: { message: 'Hi' } })).body.data.conversation_id;
    const res = await change(first, ' @Leon-Shop ');
    assert.deepStrictEqual([res.status, res.body.data?.slug], [200, 'leon-shop']);
    for (const slug of ['leon-shop', 'LEON-shop', 'first-shop']) assert.strictEqual(await nameAt(slug), 'first shop', slug);
    assert.strictEqual((await request('GET', `/api/public/chat/first-shop/${chat}`)).status, 200);
    assert.strictEqual((await request('POST', '/api/public/chat/first-shop', { body: { message: 'Hi' } })).status, 200);
    assert.strictEqual((await request('GET', `/api/public/chat/${second.business.slug}/${chat}`)).status, 404);
  });

  await t.test('nobody can take a name that is or was someone else\'s', async () => {
    for (const name of ['leon-shop', 'first-shop', 'admin']) assert.strictEqual((await change(second, name)).status, 409, name);
    assert.strictEqual((await change(first, 'first-shop')).status, 200, 'its own earlier name');
    assert.strictEqual(await nameAt('leon-shop'), 'first shop');
    assert.strictEqual((await db('old_usernames').where({ business_id: first.business.id })).length, 1);
  });

  await t.test('unusable names are refused', async () => {
    const third = await app.createOwner('third');
    for (const name of ['ab', 'x'.repeat(31), '-abc', 'abc-', 'a b c', 'a/b', '\u1261\u1293\u1261', null, { a: 1 }]) {
      assert.strictEqual((await change(third, name)).status, 422, String(name));
    }
    assert.strictEqual((await request('PUT', '/api/business/username', { body: { username: 'free-name' } })).status, 401);
  });

  await t.test('two shops asking at the same time cannot both get it', async () => {
    const results = await Promise.all([change(first, 'same-name'), change(second, 'same-name')]);
    assert.deepStrictEqual(results.map((r) => r.status).sort(), [200, 409]);
  });
});
