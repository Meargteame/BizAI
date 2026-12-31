/** Signing in with Google and Telegram, against a stand-in that signs like they do. */
import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { startTestApp } from '../helpers/testApp.js';

const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const strangers = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ISSUER = { google: 'https://accounts.google.com', telegram: 'https://oauth.telegram.org' };

test('Signing in with Google or Telegram', async (t) => {
  const app = await startTestApp({ env: { GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret', TELEGRAM_LOGIN_CLIENT_ID: '777', TELEGRAM_LOGIN_CLIENT_SECRET: 't-secret', PUBLIC_URL: 'https://bizai.example' } });
  t.after(() => app.close());
  const { db, request } = app;

  // The provider: remembers what each code stands for, and checks the exchange.
  const normal = globalThis.fetch;
  t.after(() => { globalThis.fetch = normal; });
  let claims;
  let signWith = keys;
  let challenge;
  let exchanges = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (/certs$|jwks\.json$/.test(url)) return Response.json({ keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }] });
    if (!/googleapis\.com\/token$|oauth\.telegram\.org\/token$/.test(url)) return normal(input, init);
    exchanges++;
    const body = new URLSearchParams(init.body);
    assert.strictEqual(crypto.createHash('sha256').update(body.get('code_verifier')).digest('base64url'), challenge);
    assert.match(Buffer.from(init.headers.Authorization.slice(6), 'base64').toString(), /^(g-id:g-secret|777:t-secret)$/);
    return Response.json({ id_token: jwt.sign({ exp: Math.floor(Date.now() / 1000) + 300, ...claims }, signWith.privateKey, { algorithm: 'RS256', keyid: 'k1' }) });
  };

  const cookiesOf = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
  const start = async (provider, { connect, token } = {}) => {
    const res = await request('POST', `/api/auth/${provider}/start`, { body: { connect }, token });
    if (res.status !== 200) return { status: res.status };
    const url = new URL(res.body.data.url);
    challenge = url.searchParams.get('code_challenge');
    assert.match(res.headers.getSetCookie()[0], /HttpOnly; SameSite=Lax; Secure/);
    return { url, cookie: cookiesOf(res), state: url.searchParams.get('state') };
  };
  const callback = async (provider, { state, cookie, code = 'c' }) => {
    const res = await normal(`${app.url}/api/auth/${provider}/callback?${new URLSearchParams({ state, code })}`, { redirect: 'manual', headers: { cookie } });
    return { to: res.headers.get('location'), cookie: cookiesOf(res) };
  };
  /** The whole way. `person` is what the provider says about them. */
  const go = async (provider, person, options = {}) => {
    const begun = await start(provider, options);
    claims = { iss: ISSUER[provider], aud: provider === 'google' ? 'g-id' : '777', ...(provider === 'google' && { nonce: begun.url.searchParams.get('nonce') }), ...person };
    const back = await callback(provider, begun);
    const session = back.cookie && await request('POST', '/api/auth/session', { headers: { cookie: back.cookie } });
    return { ...back, token: session?.body?.data?.token };
  };
  const me = async (token) => (await request('GET', '/api/auth/me', { token })).body.data?.user;
  const hana = { sub: 'g-1', name: 'Hana', email: 'Hana@gmail.com', email_verified: true };

  await t.test('the person is sent to the right place', async () => {
    assert.deepStrictEqual((await request('GET', '/api/auth/providers')).body.data, ['google', 'telegram']);
    const { url } = await start('telegram');
    assert.strictEqual(url.origin + url.pathname, 'https://oauth.telegram.org/auth');
    assert.strictEqual(url.searchParams.get('redirect_uri'), 'https://bizai.example/api/auth/telegram/callback');
    assert.strictEqual((await start('facebook')).status, 404);
    assert.strictEqual((await start('constructor')).status, 404);
  });

  let token;
  await t.test('the first time makes an account, later times find it', async () => {
    const first = await go('google', hana);
    assert.strictEqual(first.to, '/signing-in');
    token = first.token;
    const user = await me(token);
    assert.deepStrictEqual([user.name, user.email, user.has_password, user.identities], ['Hana', 'hana@gmail.com', false, [{ provider: 'google', label: 'Hana@gmail.com' }]]);
    const again = await go('google', { ...hana, email: 'new@gmail.com' });
    assert.strictEqual((await me(again.token)).id, user.id, 'a changed email is still the same person');
  });

  await t.test('Telegram people have no email', async () => {
    const { token: tg } = await go('telegram', { sub: 't-1', name: 'Abel', preferred_username: 'abel' });
    const user = await me(tg);
    assert.deepStrictEqual([user.name, user.email, user.identities[0].label], ['Abel', null, '@abel']);
    assert.strictEqual((await request('POST', '/api/business', { token: tg, body: { name: 'Abel shop' } })).status, 201);
    assert.strictEqual((await request('POST', '/api/auth/login', { body: { email: 'hana@gmail.com', password: 'Password123!' } })).status, 401, 'an account without a password');
  });

  await t.test('an account with the same email is not taken over', async () => {
    const owner = await app.createOwner('owner');
    const result = await go('google', { sub: 'g-9', name: 'X', email: owner.email, email_verified: true });
    assert.deepStrictEqual([result.to, result.token], ['/login?problem=email-taken', undefined]);
  });

  await t.test('Gmail addresses are stored like everywhere else', async () => {
    const creds = { email: 'john.doe@gmail.com', password: 'Password123!' };
    assert.strictEqual((await request('POST', '/api/auth/register', { body: { name: 'John', ...creds } })).status, 201);
    assert.strictEqual((await go('google', { sub: 'g-20', name: 'John', email: creds.email, email_verified: true })).to, '/login?problem=email-taken');
    const { token: sara } = await go('google', { sub: 'g-21', name: 'Sara', email: 'Sara.Bekele@gmail.com', email_verified: 'true' });
    const user = await me(sara);
    // Where a password reset looks for it
    assert.deepStrictEqual([user.email, user.identities[0].label], ['sarabekele@gmail.com', 'Sara.Bekele@gmail.com']);
    const { token: unsure } = await go('google', { sub: 'g-22', name: 'Unsure', email: 'unsure@gmail.com', email_verified: 'false' });
    assert.strictEqual((await me(unsure)).email, null);
  });

  await t.test('nothing started before a password reset gets back in', async () => {
    const owner = await app.createOwner('reset');
    const { id } = await db('users').where({ email: owner.email }).first('id');
    const begun = await start('google', { connect: true, token: owner.token });
    claims = { iss: ISSUER.google, aud: 'g-id', nonce: begun.url.searchParams.get('nonce'), sub: 'g-30', name: 'Intruder' };
    await db('users').where({ id }).update({ sessions_valid_from: new Date(Date.now() + 2000) });
    assert.strictEqual((await callback('google', begun)).to, '/settings?tab=account&problem=expired');
    assert.strictEqual((await db('user_identities').where({ user_id: id })).length, 0);

    await db('users').where({ id }).update({ sessions_valid_from: null });
    assert.strictEqual((await go('google', { sub: 'g-30', name: 'Owner' }, { connect: true, token: owner.token })).to, '/settings?tab=account');
    const again = await start('google');
    claims.nonce = again.url.searchParams.get('nonce');
    const { cookie } = await callback('google', again);
    const swap = () => request('POST', '/api/auth/session', { headers: { cookie } });
    assert.strictEqual((await swap()).status, 200);
    await db('users').where({ id }).update({ sessions_valid_from: new Date(Date.now() + 2000) });
    assert.strictEqual((await swap()).status, 400);
  });

  await t.test('an account without a password is deleted by typing DELETE', async () => {
    const { token: leaving } = await go('google', { sub: 'g-40', name: 'Leaving' });
    const remove = (body) => request('DELETE', '/api/auth/account', { token: leaving, body });
    assert.strictEqual((await remove({})).status, 422);
    assert.strictEqual((await remove({ confirm: 'DELETE' })).status, 200);
    assert.strictEqual((await db('user_identities').where({ subject: 'g-40' })).length, 0);
  });

  await t.test('connecting, and not losing the last way in', async () => {
    const owner = await app.createOwner('second');
    assert.strictEqual((await start('google', { connect: true })).status, 401);
    const person = { sub: 'g-5', name: 'Second', email: 'other@gmail.com', email_verified: true };
    assert.strictEqual((await go('google', person, { connect: true, token: owner.token })).to, '/settings?tab=account');
    assert.strictEqual((await me((await go('google', person)).token)).email, owner.email);
    assert.strictEqual((await go('google', hana, { connect: true, token: owner.token })).to, '/settings?tab=account&problem=used-elsewhere');
    assert.strictEqual((await request('DELETE', '/api/auth/google', { token: owner.token })).status, 200);
    assert.strictEqual((await request('DELETE', '/api/auth/google', { token })).status, 409);
    assert.strictEqual((await me(token)).identities.length, 1);
  });

  await t.test('forged and replayed answers are refused', async () => {
    const users = async () => Number((await db('users').count('id as n').first()).n);
    const before = await users();
    const fails = async (person) => assert.strictEqual((await go('google', { sub: 'evil', name: 'E', ...person })).to, '/login?problem=failed');
    await fails({ aud: 'another-app' });
    await fails({ iss: 'https://evil.example' });
    await fails({ nonce: 'old' });
    await fails({ exp: Math.floor(Date.now() / 1000) - 3600 });
    signWith = strangers;
    await fails({});
    signWith = keys;

    const count = exchanges;
    const begun = await start('google');
    for (const attempt of [{ ...begun, state: 'x' }, { ...begun, cookie: '' }, { ...begun, cookie: 'bizai_signin=abc' }]) {
      assert.strictEqual((await callback('google', attempt)).to, '/login?problem=expired');
    }
    assert.strictEqual((await callback('telegram', begun)).to, '/login?problem=expired', 'a cookie for the other provider');
    assert.strictEqual((await callback('google', { ...begun, code: '' })).to, '/login?problem=cancelled');
    assert.strictEqual(exchanges, count);
    assert.strictEqual((await request('POST', '/api/auth/session', { headers: { cookie: begun.cookie.replace('bizai_signin', 'bizai_session') } })).status, 400);
    assert.strictEqual((await request('GET', '/api/auth/me', { token: begun.cookie.split('=')[1] })).status, 401);
    assert.strictEqual(await users(), before);
  });
});
