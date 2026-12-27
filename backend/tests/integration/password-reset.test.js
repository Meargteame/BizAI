const test = require('node:test');
const assert = require('node:assert');
const { startTestApp } = require('../helpers/testApp');
const { startMailbox } = require('../helpers/mailbox');

test('Owners can reset a forgotten password', async (t) => {
  const mailbox = await startMailbox();
  const app = await startTestApp({ env: { SMTP_URL: mailbox.url, MAIL_FROM: 'BizAI <hello@bizai.example>', PUBLIC_URL: 'https://bizai.example' } });
  t.after(async () => { await app.close(); mailbox.close(); });
  const { request, db } = app;
  const owner = await app.createOwner('forgetful');
  const other = await app.createOwner('other');

  const forgot = (email, headers) => request('POST', '/api/auth/forgot-password', { body: { email }, headers });
  const reset = (token, password) => request('POST', '/api/auth/reset-password', { body: { token, password } });
  const login = (email, password) => request('POST', '/api/auth/login', { body: { email, password } });
  const tokenIn = (mail) => mail.match(/https:\/\/bizai\.example\/reset-password#([0-9a-f]{64})/)?.[1];
  let token;

  await t.test('the answer does not reveal who has an account', async () => {
    const known = await forgot(owner.email, { Host: 'evil.example', 'X-Forwarded-Host': 'evil.example' });
    const unknown = await forgot('nobody@example.com');
    assert.strictEqual(known.status, 200);
    assert.deepStrictEqual([unknown.status, unknown.body], [known.status, known.body]);

    const mail = await mailbox.next(1);
    assert.match(mail, new RegExp(`To: ${owner.email}`));
    assert.ok(!mail.includes('evil.example'));
    token = tokenIn(mail);
    assert.ok(token, 'the email has a link');
    assert.strictEqual((await db('password_resets')).length, 1);
    assert.ok(!JSON.stringify(await db('password_resets')).includes(token), 'only a hash is stored');
  });

  await t.test('bad links and short passwords are refused, and the link survives them', async () => {
    assert.strictEqual((await reset('0'.repeat(64), 'NewPassword1')).status, 400);
    assert.strictEqual((await reset({ x: 1 }, 'NewPassword1')).status, 422);
    assert.strictEqual((await reset(token, 'short')).status, 422);
    assert.strictEqual((await login(owner.email, owner.password)).status, 200);
  });

  await t.test('a link works once, even when used twice at the same time', async () => {
    await new Promise((r) => setTimeout(r, 1100)); // tokens count in whole seconds
    const results = await Promise.all([reset(token, 'NewPassword1'), reset(token, 'NewPassword2')]);
    assert.deepStrictEqual(results.map((r) => r.status).sort(), [200, 400]);
    const password = results[0].status === 200 ? 'NewPassword1' : 'NewPassword2';

    assert.strictEqual((await login(owner.email, owner.password)).status, 401, 'the old password stops working');
    const session = await login(owner.email, password);
    assert.strictEqual(session.status, 200);

    assert.strictEqual((await request('GET', '/api/auth/me', { token: owner.token })).status, 401, 'old sessions end');
    assert.strictEqual((await request('GET', '/api/auth/me', { token: session.body.data.token })).status, 200);
    assert.strictEqual((await request('GET', '/api/auth/me', { token: other.token })).status, 200, 'other owners stay signed in');
  });

  await t.test('an old link is refused', async () => {
    await forgot(other.email);
    const late = tokenIn(await mailbox.next(2));
    await db('password_resets').update({ expires_at: new Date(Date.now() - 1000) });
    assert.strictEqual((await reset(late, 'NewPassword1')).status, 400);
    assert.strictEqual((await login(other.email, other.password)).status, 200);
  });

  await t.test('one address cannot be flooded with emails', async () => {
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await forgot('flood@example.com')).status);
    assert.deepStrictEqual(statuses, [200, 200, 200, 200, 200, 429]);
  });
});
