import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';
import { startMailbox } from '../helpers/mailbox.js';

test('The administrator hears about problems', async (t) => {
  const mailbox = await startMailbox();
  const app = await startTestApp({ env: {
    SMTP_URL: mailbox.url, MAIL_FROM: 'Sellumi <hello@bizai.example>', ALERT_EMAIL: 'admin@bizai.example', LLM_API_KEY: 'k', LLM_TIMEOUT_MS: '300',
  } });
  t.after(async () => { await app.close(); mailbox.close(); });
  const { request, db } = app;
  const owner = await app.createOwner('owner');
  const ask = (message) => request('POST', `/api/public/chat/${owner.business.slug}`, { body: { message } });

  await t.test('the health check notices a lost database', async () => {
    const good = await request('GET', '/api/health');
    assert.deepStrictEqual([good.status, good.body.status, good.body.database], [200, 'healthy', true]);
    if (app.realServer) return; // its database connection cannot be replaced from here
    const { acquireConnection } = db.client;
    db.client.acquireConnection = () => Promise.reject(new Error('connection refused'));
    const bad = await request('GET', '/api/health').finally(() => { db.client.acquireConnection = acquireConnection; });
    assert.deepStrictEqual([bad.status, bad.body.status], [503, 'unhealthy']);
  });

  await t.test('a failing request is emailed once, without what the customer wrote', async () => {
    app.ai.handler = () => aiReply('ok');
    await db.raw(`create function fail() returns trigger as $$ begin raise exception 'broken by %', new.content; end $$ language plpgsql`);
    await db.raw('create trigger fail before insert on messages for each row execute function fail()');
    const secret = 'my phone is 0911999888';
    for (let i = 0; i < 3; i++) assert.strictEqual((await ask(secret)).status, 500);
    const mail = await mailbox.next(1);
    assert.match(mail, /To: admin@bizai\.example/);
    assert.match(mail, /Subject: Sellumi problem: POST \/api\/public\/chat\/:shop/);
    assert.ok(!mail.includes('0911999888') && !mail.includes(owner.business.slug));
    assert.match(mail, /error P0001\s+at /, 'it says what kind of error, and where');
    await db.raw('drop trigger fail on messages');
  });

  await t.test('so is an AI that stops answering', async () => {
    app.ai.handler = () => new Response('{"error":"key 123 expired"}', { status: 403 });
    assert.strictEqual((await ask('Hello')).body.data.ai_status, 'error');
    const mail = await mailbox.next(2);
    assert.match(mail, /Subject: Sellumi problem: AI/);
    assert.match(mail, /HTTP 403/);
    assert.ok(!mail.includes('expired'));
    await new Promise((r) => { setTimeout(r, 200); });
    assert.strictEqual(mailbox.mails.length, 2, 'no more emails than that');
  });

  await t.test('follow-up messages warn about prices the shop never wrote', async () => {
    const as = { token: owner.token };
    await request('POST', '/api/products', { ...as, body: { name: 'Habesha Kemis', price: 4500 } });
    const lead = (await request('POST', '/api/leads', { ...as, body: { name: 'Sara' } })).body.data;
    const followUp = async (text) => {
      app.ai.handler = () => aiReply(text);
      return (await request('POST', '/api/ai/follow-up', { ...as, body: { lead_id: lead.id, tone: 'special_offer' } })).body.data;
    };
    assert.deepStrictEqual((await followUp('The Habesha Kemis is 4500 birr.')).unknown_amounts, []);
    assert.deepStrictEqual((await followUp('Only today: 3500 birr, 20% off!')).unknown_amounts, ['3500 birr', '20%']);
    assert.match(app.ai.calls.at(-1).body.contents[0].parts[0].text, /Habesha Kemis: 4500 ETB/);
  });
});
