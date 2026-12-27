const test = require('node:test');
const assert = require('node:assert');
const { startTestApp } = require('../helpers/testApp');

test('Without email set up, a password reset says so instead of pretending', async (t) => {
  const app = await startTestApp({ env: { SMTP_URL: '', MAIL_FROM: '' } });
  t.after(() => app.close());
  const owner = await app.createOwner('owner');
  const res = await app.request('POST', '/api/auth/forgot-password', { body: { email: owner.email } });
  assert.strictEqual(res.status, 503);
  assert.strictEqual((await app.db('password_resets')).length, 0);
});
