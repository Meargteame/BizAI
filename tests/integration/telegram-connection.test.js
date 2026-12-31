import test from 'node:test';
import assert from 'node:assert';
import { startTestApp } from '../helpers/testApp.js';

const tokenOf = (id) => `${id}:${'k'.repeat(35)}`;

test('Owners can connect their own Telegram bot', async (t) => {
  const app = await startTestApp({ env: { PUBLIC_URL: 'https://bizai.example' } });
  t.after(() => app.close());
  const { request, db, telegram } = app;
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const { default: config } = await import('#server/config.js');
  const inMemory = { skip: app.realServer && 'changes settings inside the app, which a built server keeps to itself' };
  const first = await app.createOwner('first');
  const second = await app.createOwner('second');

  const getMe = ({ token }) => ({ ok: true, result: { id: +token.split(':')[0], username: `bot_${token.split(':')[0]}` } });
  const works = (call) => (call.method === 'getMe' ? getMe(call) : { ok: true, result: true });
  telegram.handler = works;
  const connect = (o, token) => request('POST', '/api/integrations/telegram/connection', { token: o.token, body: { token } });
  const disconnect = (o) => request('DELETE', '/api/integrations/telegram/connection', { token: o.token });
  const status = async (o) => (await request('GET', '/api/integrations/status', { token: o.token })).body.data.telegram;
  const linked = async (o) => (await db('channel_connections').where({ business_id: o.business.id })).map((c) => c.external_id);

  await t.test('connecting registers the webhook for this business', async () => {
    assert.strictEqual((await status(first)).can_connect, true);
    const res = await connect(first, ` ${tokenOf(11111)} `);
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.data.bot_username, 'bot_11111');
    assert.deepStrictEqual(telegram.calls.find((c) => c.method === 'setWebhook'), {
      token: tokenOf(11111),
      method: 'setWebhook',
      params: {
        url: `https://bizai.example/api/integrations/telegram/webhook?business_id=${first.business.id}&bot_id=11111`,
        secret_token: telegramSecretFor(first.business.id, '11111'),
        allowed_updates: ['message', 'callback_query', 'inline_query', 'business_connection', 'business_message', 'edited_business_message', 'deleted_business_messages', 'my_chat_member', 'channel_post', 'edited_channel_post'],
      },
    });
    const s = await status(first);
    assert.strictEqual(s.connected, true);
    assert.strictEqual(s.bot_username, 'bot_11111');
    assert.strictEqual((await status(second)).connected, false);
  });

  await t.test('the token is stored encrypted, for this business only, and never returned', async () => {
    const { encrypt, decrypt } = await import('#server/lib/secrets.js');
    const row = await db('channel_connections').first();
    assert.ok(!JSON.stringify(row).includes('kkkkk'));
    assert.strictEqual(decrypt(row.credentials, first.business.id), tokenOf(11111));
    assert.strictEqual(decrypt(row.credentials, second.business.id), null);
    assert.strictEqual(decrypt('garbage', first.business.id), null);
    assert.notStrictEqual(encrypt('same', 'x'), encrypt('same', 'x'));
    const all = await request('GET', '/api/integrations/status', { token: first.token });
    assert.ok(!all.text.includes('kkkkk') && !all.text.includes(row.credentials));
  });

  await t.test('a bot cannot be connected to two businesses', async () => {
    const res = await connect(second, tokenOf(11111));
    assert.strictEqual(res.status, 409);
    assert.notStrictEqual(telegram.calls.at(-1).method, 'setWebhook', 'the first business keeps its messages');
    assert.deepStrictEqual(await linked(second), []);
  });

  await t.test('two businesses connecting the same bot at once: only one wins', async () => {
    const results = await Promise.all([connect(second, tokenOf(22222)), connect(first, tokenOf(22222))]);
    assert.deepStrictEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.strictEqual((await db('channel_connections').where({ external_id: '22222' })).length, 1);
    await db('channel_connections').del();
    await connect(first, tokenOf(11111));
  });

  await t.test('a failed change keeps the bot that worked', async () => {
    for (const [handler, code, message] of [
      [(c) => (c.method === 'getMe' ? { ok: false, error_code: 401 } : works(c)), 422, /does not recognise/],
      [(c) => (c.method === 'setWebhook' ? { ok: false, error_code: 400 } : works(c)), 502, /did not accept/],
      [() => { throw new TypeError('fetch failed'); }, 502, /did not answer/],
    ]) {
      telegram.handler = handler;
      const res = await connect(first, tokenOf(33333));
      assert.strictEqual(res.status, code);
      assert.match(res.body.error, message);
      assert.deepStrictEqual(await linked(first), ['11111']);
    }
    telegram.handler = works;
  });

  await t.test('text that is not a token never reaches Telegram', async () => {
    const calls = telegram.calls.length;
    for (const token of ['', 'abc', '123:short', `1/../x:${'a'.repeat(35)}`, null, 5, {}]) {
      assert.strictEqual((await connect(first, token)).status, 422);
    }
    assert.strictEqual(telegram.calls.length, calls);
  });

  let update = 1;
  const message = (bot, { o = first, secret = telegramSecretFor(o.business.id, bot) } = {}) =>
    request('POST', `/api/integrations/telegram/webhook?business_id=${o.business.id}&bot_id=${bot}`, {
      headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: { update_id: update++, message: { chat: { id: 1 }, from: { id: 1, first_name: 'Sara' }, text: 'hi' } },
    });

  await t.test('only the connected bot is answered', async () => {
    assert.strictEqual((await message('11111')).body.method, 'sendMessage');
    assert.strictEqual((await message('99999')).status, 401, 'a bot that was never fully connected');
    assert.strictEqual((await message('11111', { secret: telegramSecretFor(first.business.id) })).status, 401);
    assert.strictEqual((await message('11111', { secret: telegramSecretFor(first.business.id, '99999') })).status, 401);
    assert.strictEqual((await message('11111', { o: second })).status, 401);
    assert.strictEqual((await message('1 or 1')).status, 401);
  });

  await t.test('connecting many times at once cannot tie up the database', async () => {
    let waiting = 0;
    let release;
    const gate = new Promise((r) => { release = r; });
    telegram.handler = async (call) => { if (call.method === 'setWebhook') { waiting++; await gate; } return works(call); };
    const attempts = Array.from({ length: 15 }, () => connect(first, tokenOf(11111)));
    while (!waiting) await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual((await request('GET', '/api/business', { token: second.token })).status, 200, 'others are served meanwhile');
    release();
    const statuses = (await Promise.all(attempts)).map((r) => r.status);
    telegram.handler = works;
    assert.ok(statuses.includes(201) && statuses.includes(429));
    assert.ok(statuses.every((s) => [201, 429].includes(s)));
    assert.deepStrictEqual(await linked(first), ['11111']);
  });

  await t.test('switching to another bot releases the old one', async () => {
    assert.strictEqual((await connect(first, tokenOf(44444))).status, 201);
    assert.deepStrictEqual(await linked(first), ['44444']);
    assert.deepStrictEqual(telegram.calls.find((c) => c.method === 'deleteWebhook'), { token: tokenOf(11111), method: 'deleteWebhook', params: {} });
    assert.strictEqual((await message('11111')).status, 401, 'even if Telegram kept its webhook');
    assert.strictEqual((await message('44444')).body.method, 'sendMessage');
  });

  await t.test('disconnecting only succeeds when Telegram has let go', async () => {
    telegram.handler = () => { throw new TypeError('fetch failed'); };
    assert.strictEqual((await disconnect(first)).status, 502);
    assert.deepStrictEqual(await linked(first), ['44444']);
    telegram.handler = () => ({ ok: false, error_code: 401 }); // the owner revoked the token
    assert.strictEqual((await disconnect(first)).status, 200);
    assert.deepStrictEqual(await linked(first), []);
    assert.strictEqual((await status(first)).connected, false, 'earlier messages do not count as connected');
    telegram.handler = works;
    assert.strictEqual((await disconnect(first)).status, 200, 'repeating is harmless');
  });

  await t.test('only the owner may connect or disconnect', async () => {
    await db('business_members').where({ business_id: second.business.id }).update({ role: 'staff' });
    assert.strictEqual((await connect(second, tokenOf(55555))).status, 403);
    assert.strictEqual((await disconnect(second)).status, 403);
    assert.strictEqual((await request('POST', '/api/integrations/telegram/connection', { body: { token: tokenOf(5) } })).status, 401);
  });

  await t.test('after the server secret changes, the owner is asked to reconnect', inMemory, async () => {
    await connect(first, tokenOf(11111));
    const secret = config.channelWebhookSecret;
    config.channelWebhookSecret = 'z'.repeat(64);
    const s = await status(first);
    config.channelWebhookSecret = secret;
    assert.strictEqual(s.connected, false);
    assert.strictEqual(s.needs_reconnect, true);
  });

  await t.test('without a public address, connecting is unavailable', inMemory, async () => {
    const { publicUrl } = config;
    config.publicUrl = '';
    assert.strictEqual((await status(first)).can_connect, false);
    assert.strictEqual((await connect(first, tokenOf(11111))).status, 503);
    config.publicUrl = publicUrl;
  });
});
