import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

test('Owners can delete their account', async (t) => {
  const app = await startTestApp({ env: { PUBLIC_URL: 'https://bizai.example' } });
  t.after(() => app.close());
  const { db, request, telegram } = app;
  const remove = (owner, body) => request('DELETE', '/api/auth/account', { token: owner.token, body });

  /** A row in every table that belongs to a shop, linked like real ones. */
  const fill = async (owner) => {
    const business_id = owner.business.id;
    const { id: user_id } = await db('users').where({ email: owner.email }).first('id');
    const add = async (table, row) => (await db(table).insert({ business_id, ...row }).returning('*'))[0];
    const { id: customer_id } = await add('customers', { name: 'Hana', phone: '0911223344' });
    const { id: lead_id } = await add('leads', { customer_id, name: 'Hana' });
    const account = await add('telegram_accounts', { bot_id: `1${business_id}`, user_id: '2', connection_id: 'c' });
    await add('telegram_bot_requests', { user_id: business_id });
    const chat = await add('conversations', { customer_id, lead_id, telegram_account_id: account.id });
    await db('messages').insert({ conversation_id: chat.id, role: 'user', content: 'Hello' });
    await add('appointments', { customer_id, date: '2027-01-05' });
    await add('channel_identities', { customer_id, channel: 'telegram', external_id: '5' });
    await add('channel_connections', { channel: 'whatsapp', external_id: `wa-${business_id}` });
    const document = await add('knowledge_documents', { title: 'Notes' });
    await add('knowledge_chunks', { document_id: document.id, content: 'Text' });
    const product = await add('products', { name: 'Coffee' });
    await add('product_options', { product_id: product.id, name: 'L' });
    const order = await add('orders', { number: 1, customer_id, conversation_id: chat.id, channel: 'telegram', currency: 'ETB' });
    await db('order_items').insert({ order_id: order.id, product_id: product.id, name: 'Coffee', quantity: 1 });
    await add('telegram_visits', { user_id: '5', product_id: product.id });
    await add('owner_alerts', { bot_id: '1', chat_id: business_id, message_id: 1, conversation_id: chat.id });
    await add('product_images', { product_id: product.id, data: Buffer.from('x') });
    const channel = await add('telegram_channels', { bot_id: '1', chat_id: business_id, title: 'Shop', added_by: '2' });
    await db('telegram_channel_posts').insert({ channel_id: channel.id, message_id: 1, found: '[]' });
    await db('telegram_album_photos').insert({ channel_id: channel.id, message_id: 1, album_id: 'a', file_id: 'f' });
    await add('faqs', { question: 'Q', answer: 'A' });
    await add('business_policies', { title: 'T', content: 'C' });
    await add('ai_generations', { user_id });
    await add('ai_daily_usage', { day: '2027-01-01' });
    await add('ai_visitor_usage', { day: '2027-01-01', visitor_key: 'k' });
    await add('analytics_events', { event_type: 'chat' });
    await add('webhook_events', { channel: 'telegram', scope: business_id, event_id: '1' });
    await add('old_usernames', { username: `old-${business_id}` });
    await add('feedback', { user_id, text: 'Hello' });
    await add('payments', { months: 1, amount: 500, reference: 'FT1' });
    await add('team_invites', { code_hash: business_id, expires_at: new Date() });
    const { id: message_id } = await db('messages').where({ conversation_id: chat.id }).first('id');
    await add('message_images', { message_id, data: Buffer.from('x') });
    await db('password_resets').insert({ token_hash: business_id, user_id, expires_at: new Date() });
    await db('user_identities').insert({ user_id, provider: 'google', subject: business_id });
  };
  const SHARED = ['rate_limits', 'knex_migrations', 'knex_migrations_lock'];
  const counts = async () => {
    const { rows } = await db.raw("select tablename from pg_tables where schemaname = 'public'");
    const tables = rows.map((r) => r.tablename).filter((name) => !SHARED.includes(name)).sort();
    return Object.fromEntries(await Promise.all(tables.map(async (name) => [name, Number((await db(name).count('* as n').first()).n)])));
  };
  const connectBot = async (owner, id) => {
    telegram.handler = ({ method }) => ({ ok: true, result: method === 'getMe' ? { id, username: `bot_${id}` } : true });
    const body = { token: `${id}:${'a'.repeat(35)}` };
    assert.ok((await request('POST', '/api/integrations/telegram/connection', { token: owner.token, body })).status < 300);
  };

  const staying = await app.createOwner('staying');
  await fill(staying);
  const before = await counts();
  assert.deepStrictEqual(Object.keys(before).filter((name) => !before[name]), [], 'fill() covers every table');

  await t.test('only with the right password', async () => {
    const owner = await app.createOwner('careful');
    assert.strictEqual((await request('DELETE', '/api/auth/account', { body: { password: owner.password } })).status, 401);
    for (const [body, status] of [[{}, 422], [{ confirm: 'DELETE' }, 422], [{ password: { x: 1 } }, 422], [{ password: 'wrong' }, 403]]) {
      assert.strictEqual((await remove(owner, body)).status, status);
    }
    for (let i = 0; i < 6; i++) await remove(owner, { password: `wrong-${i}` });
    assert.strictEqual((await remove(owner, { password: owner.password })).status, 429);
    assert.strictEqual((await request('GET', '/api/auth/me', { token: owner.token })).body.data.business.id, owner.business.id);
    await db('businesses').where({ id: owner.business.id }).del();
    await db('users').where({ email: owner.email }).del();
  });

  await t.test('everything of the shop goes, and other shops stay', async () => {
    const owner = await app.createOwner('leaving');
    await fill(owner);
    await connectBot(owner, 111111);
    assert.strictEqual((await remove(owner, { password: owner.password })).status, 200);
    assert.ok(telegram.calls.slice(-3).some((c) => c.method === 'deleteWebhook'));
    assert.deepStrictEqual(await counts(), before);
    assert.strictEqual((await request('GET', '/api/auth/me', { token: owner.token })).status, 401);
    assert.strictEqual((await request('GET', '/api/auth/me', { token: staying.token })).body.data.business.id, staying.business.id);
  });

  await t.test('also when Telegram does not answer', async () => {
    const owner = await app.createOwner('offline');
    await connectBot(owner, 222222);
    telegram.handler = () => { throw new Error('offline'); };
    assert.strictEqual((await remove(owner, { password: owner.password })).status, 200);
    assert.deepStrictEqual(await counts(), before);
  });
});
