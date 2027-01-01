/** Who may see all shops, pausing, plans and payments, helpers and feedback. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

const DAY = 24 * 60 * 60 * 1000;

test('Running the platform', async (t) => {
  const app = await startTestApp({ env: {
    LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite', ADMIN_EMAILS: 'Boss@Example.com', PLAN_PRICE_BIRR: '500', PLAN_PAYMENT_INFO: 'telebirr 0911', TRIAL_DAYS: '14', CRON_SECRET: 'secret',
  } });
  t.after(() => app.close());
  const { request, db, ai } = app;
  const boss = await app.createOwner('boss');
  const shop = await app.createOwner('shop');
  const id = shop.business.id;
  const api = (method, route, who = shop, body) => request(method, `/api${route}`, { token: who?.token, body });
  const userId = async (who) => (await db('users').where({ email: who.email }).first('id')).id;
  const row = () => db('businesses').where({ id }).first();
  const ask = async () => (await request('POST', `/api/public/chat/${shop.business.slug}`, { body: { message: 'Hi' } }));
  const me = async (who = shop) => (await api('GET', '/auth/me', who)).body.data;
  ai.handler = () => aiReply('Hello!');

  await t.test('only a checked Google address from the list opens it', async () => {
    const pages = [['GET', '/admin'], ['PUT', `/admin/shops/${id}`], ['PUT', `/admin/payments/${id}`], ['PUT', `/admin/feedback/${id}`]];
    for (const [method, route] of pages) {
      assert.strictEqual((await api(method, route, null)).status, 401);
      assert.strictEqual((await api(method, route, boss, method === 'GET' ? undefined : {})).status, 404);
    }
    // An email that somebody only typed, and the same label from another provider, prove nothing
    await db('users').where({ id: await userId(shop) }).update({ email: 'boss@example.com' });
    await db('user_identities').insert({ user_id: await userId({ email: 'boss@example.com' }), provider: 'telegram', subject: '1', label: 'boss@example.com' });
    assert.strictEqual((await api('GET', '/admin')).status, 404);
    assert.strictEqual((await me()).user.is_admin, false);
    await db('users').where({ email: 'boss@example.com' }).update({ email: shop.email });
    await db('user_identities').insert({ user_id: await userId(boss), provider: 'google', subject: '2', label: 'boss@example.com' });
    assert.strictEqual((await me(boss)).user.is_admin, true);
    const { shops, billing } = (await api('GET', '/admin', boss)).body.data;
    assert.strictEqual(shops.length, 2);
    assert.strictEqual(shops.find((s) => s.id === id).owner_email, shop.email);
    assert.strictEqual(billing.price, 500);
  });

  await t.test('a paused shop is closed, and opens again', async () => {
    const chat = (await ask()).body.data.conversation_id;
    const change = (body) => api('PUT', `/admin/shops/${id}`, boss, body);
    assert.strictEqual((await change({ paused: true, reason: 'Fake goods' })).status, 200);
    assert.strictEqual((await request('GET', `/api/public/business/${shop.business.slug}`)).status, 404);
    assert.strictEqual((await ask()).status, 404);
    assert.strictEqual((await request('GET', `/api/public/chat/${shop.business.slug}/${chat}`)).status, 403, 'the page keeps the chat');
    const { business } = await me();
    assert.deepStrictEqual([business.plan.problem, business.plan.reason], ['paused', 'Fake goods']);
    for (const key of ['ai_daily_limit_usd', 'paused_at', 'pause_reason', 'reported_on']) assert.ok(!(key in business), key);
    const { calls } = ai;
    const before = calls.length;
    await api('POST', '/ai/chat', shop, { message: 'Hi' });
    assert.strictEqual(calls.length, before, 'the owner cannot use the AI either');
    await change({ paused: false });
    assert.strictEqual((await ask()).body.data.reply, 'Hello!');
    for (const body of [{ ai_daily_limit_usd: -1 }, { ai_daily_limit_usd: 'x' }, { add_months: 0 }, { add_months: 1.5 }]) assert.strictEqual((await change(body)).status, 422);
  });

  await t.test('every shop can have its own AI limit', async () => {
    await api('PUT', `/admin/shops/${id}`, boss, { ai_daily_limit_usd: 0 });
    assert.notStrictEqual((await ask()).body.data.ai_status, 'ok');
    await api('PUT', `/admin/shops/${id}`, boss, { ai_daily_limit_usd: null });
    assert.strictEqual((await row()).ai_daily_limit_usd, null);
    assert.strictEqual((await ask()).body.data.reply, 'Hello!');
  });

  await t.test('a trial begins, ends, and a checked payment goes on', async () => {
    assert.strictEqual((await request('GET', '/api/cron/daily')).status, 401);
    assert.strictEqual((await request('GET', '/api/cron/daily', { headers: { Authorization: 'Bearer secret' } })).status, 200);
    const { plan } = (await me()).business;
    assert.deepStrictEqual([plan.problem, plan.is_trial, plan.days_left], [null, true, 14]);
    await db('businesses').where({ id }).update({ trial_ends_at: new Date(Date.now() - 2 * DAY) });
    assert.strictEqual((await ask()).body.data.reply, 'Hello!', 'a few days of patience');
    await db('businesses').where({ id }).update({ trial_ends_at: new Date(Date.now() - 4 * DAY) });
    assert.strictEqual((await me()).business.plan.problem, 'unpaid');
    assert.notStrictEqual((await ask()).body.data.ai_status, 'ok');
    assert.strictEqual((await request('GET', `/api/public/business/${shop.business.slug}`)).status, 200, 'the page stays open');

    for (const body of [{ months: 0, reference: 'x' }, { months: 1, reference: ' ' }, { reference: 'x' }]) assert.strictEqual((await api('POST', '/billing', shop, body)).status, 422);
    const paid = (await api('POST', '/billing', shop, { months: 2, reference: 'FT123', amount: 1 })).body.data;
    assert.strictEqual(Number(paid.amount), 1000, 'the price is ours');
    assert.strictEqual((await api('POST', '/billing', shop, { months: 2, reference: 'FT124' })).status, 409);
    assert.strictEqual((await me()).business.plan.problem, 'unpaid', 'saying so is not enough');
    assert.strictEqual((await api('GET', '/admin', boss)).body.data.payments[0].reference, 'FT123');
    const decide = (confirmed) => api('PUT', `/admin/payments/${paid.id}`, boss, { confirmed });
    assert.strictEqual((await decide('yes')).status, 422);
    assert.deepStrictEqual((await Promise.all([decide(true), decide(true)])).map((r) => r.status).sort(), [200, 409]);
    const until = (await row()).paid_until;
    assert.ok(until > new Date(Date.now() + 57 * DAY) && until < new Date(Date.now() + 63 * DAY), 'counts from today');
    assert.strictEqual((await ask()).body.data.reply, 'Hello!');

    await api('PUT', `/admin/shops/${id}`, boss, { add_months: 1 });
    assert.ok((await row()).paid_until > new Date(until.getTime() + 27 * DAY), 'goes on from what is left');
    const again = (await api('POST', '/billing', shop, { months: 1, reference: 'FT125' })).body.data;
    await api('PUT', `/admin/payments/${again.id}`, boss, { confirmed: false });
    assert.strictEqual((await api('GET', '/billing')).body.data.payments[0].status, 'refused');
  });

  await t.test('a helper joins with a link that works once, and is not the owner', async () => {
    const make = async () => (await api('POST', '/team/invites')).body.data.url.split('code=')[1];
    const code = await make();
    assert.strictEqual((await request('GET', `/api/team/join?code=${code}`)).body.data.shop, 'shop shop');
    assert.strictEqual((await api('POST', '/team/join', null, { code })).status, 401);
    assert.strictEqual((await api('POST', '/team/join', boss, { code })).status, 409, 'has a shop already');

    const people = await Promise.all(['one', 'two'].map(async (name) => {
      const email = `${name}@example.com`;
      const { body } = await request('POST', '/api/auth/register', { body: { name, email, password: 'Password123!' } });
      return { email, token: body.data.token };
    }));
    const tries = await Promise.all(people.map((p) => api('POST', '/team/join', p, { code })));
    assert.deepStrictEqual(tries.map((r) => r.status).sort(), [201, 404]);
    const helper = people[tries.findIndex((r) => r.status === 201)];
    assert.strictEqual((await me(helper)).user.role, 'helper');
    assert.strictEqual((await api('GET', '/conversations', helper)).status, 200);
    const conv = (await api('GET', '/conversations', helper)).body.data[0];
    const forbidden = [['PUT', '/business', { name: 'Mine' }], ['POST', '/team/invites'], ['GET', '/billing'], ['POST', '/billing', { months: 1, reference: 'x' }],
      ['DELETE', `/conversations/${conv.id}`], ['POST', '/integrations/telegram/connection', { token: 'x' }], ['DELETE', '/integrations/telegram/connection'],
      ['DELETE', `/team/members/${await userId(shop)}`]];
    for (const [method, route, body] of forbidden) assert.strictEqual((await api(method, route, helper, body)).status, 403, `${method} ${route}`);
    assert.strictEqual((await api('DELETE', `/team/members/${await userId(shop)}`)).status, 404, 'the owner stays');
    assert.strictEqual((await api('DELETE', `/team/members/${await userId(helper)}`, boss)).status, 404, 'not in another shop');

    // A helper who deletes the account leaves the shop alone
    await request('DELETE', '/api/auth/account', { token: helper.token, body: { password: 'Password123!' } });
    assert.ok(await row());
    assert.strictEqual((await api('GET', '/team')).body.data.length, 1);

    const late = await make();
    await db('team_invites').update({ expires_at: new Date(Date.now() - 1000) });
    const loser = people.find((p) => p !== helper);
    assert.strictEqual((await api('POST', '/team/join', loser, { code: late })).status, 404);
    assert.strictEqual((await api('POST', '/team/join', loser, { code: await make() })).status, 201);
    assert.strictEqual((await api('DELETE', `/team/members/${await userId(loser)}`, loser)).status, 200, 'leaves');
    assert.strictEqual((await api('GET', '/conversations', loser)).status, 404);
  });

  await t.test('feedback reaches the people who run it', async () => {
    assert.strictEqual((await api('POST', '/feedback', shop, { text: ' ' })).status, 422);
    assert.strictEqual((await api('POST', '/feedback', shop, { text: 'Please add Tigrinya' })).status, 201);
    const [entry] = (await api('GET', '/admin', boss)).body.data.feedback;
    assert.deepStrictEqual([entry.text, entry.shop], ['Please add Tigrinya', 'shop shop']);
    await api('PUT', `/admin/feedback/${entry.id}`, boss);
    assert.strictEqual((await api('GET', '/admin', boss)).body.data.feedback.length, 0);
  });
});
