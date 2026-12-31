/** Customers' messages that a server has stored but not answered before it stopped. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

const BOT = 123456;

test('A restart does not lose a customer', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', PUBLIC_URL: 'https://bizai.example', ANSWER_DELAY_MS: '300', LLM_TIMEOUT_MS: '2000' } });
  t.after(() => app.close());
  const { db } = app;
  const { answerAllForgotten } = await import('#server/services/answerSoon.js');
  const { telegramSecretFor } = await import('#server/lib/webhookAuth.js');
  const { token, business } = await app.createOwner('owner');
  app.telegram.handler = ({ method }) => ({ ok: true, result: method === 'getMe' ? { id: BOT, username: 'shop_bot' } : { message_id: 1 } });
  app.ai.handler = () => aiReply('Yes, we have it.');
  await app.request('POST', '/api/integrations/telegram/connection', { token, body: { token: `${BOT}:${'a'.repeat(35)}` } });
  let id = 1;
  const update = (body) => app.request('POST', `/api/integrations/telegram/webhook?business_id=${business.id}&bot_id=${BOT}`, {
    headers: { 'X-Telegram-Bot-Api-Secret-Token': telegramSecretFor(business.id, String(BOT)) }, body: { update_id: id++, ...body },
  });
  await update({ business_connection: { id: 'conn', user: { id: 500, first_name: 'Abeba' }, user_chat_id: 500, date: 1, rights: { can_reply: true }, is_enabled: true } });
  await db('telegram_accounts').update({ approved_at: new Date() });
  await db('businesses').where({ id: business.id }).update({ owner_chat_id: '500', owner_bot_id: String(BOT) });
  const write = (chat, text) => update({ business_message: { message_id: id, business_connection_id: 'conn', date: 1, chat: { id: chat, type: 'private' }, from: { id: chat, first_name: 'Sara' }, text } });
  const chatOf = (chat) => db('conversations').where({ external_chat_id: String(chat) }).first();
  const until = async (check) => {
    for (let i = 0; i < 100; i++) {
      const result = await check();
      if (result) return result;
      await new Promise((r) => { setTimeout(r, 50); });
    }
    throw new Error('Never happened');
  };
  /** As if the server had stopped after storing the message. */
  const forget = async (chat, { minutesAgo = 5 } = {}) => {
    const conv = await chatOf(chat);
    const last = await db('messages').where({ conversation_id: conv.id }).orderBy('created_at', 'desc').first('id');
    await db('messages').where({ id: last.id }).update({ created_at: db.raw('now() - make_interval(mins => ?)', [minutesAgo]) });
    await db('conversations').where({ id: conv.id }).update({ ai_draft: null, ai_draft_for: null, answer_due_for: last.id, answer_due_at: db.raw("now() - interval '1 second'") });
  };

  await t.test('a message is due until it is answered', async () => {
    await write(7, 'Do you have shoes?');
    const due = await chatOf(7);
    assert.ok(due.answer_due_for);
    assert.ok(due.answer_due_at > new Date(Date.now() + 30000), 'not before the first attempt must be over');
    await until(async () => (await chatOf(7)).ai_draft && !(await chatOf(7)).answer_due_at);
    const asked = app.ai.calls.length;
    await answerAllForgotten();
    assert.strictEqual(app.ai.calls.length, asked, 'nothing is left to do');
  });

  await t.test('a forgotten message is answered once, by whichever server looks first', async () => {
    await forget(7);
    const asked = app.ai.calls.length;
    await Promise.all([answerAllForgotten(), answerAllForgotten()]);
    assert.strictEqual(app.ai.calls.length, asked + 1);
    const conv = await chatOf(7);
    assert.strictEqual(conv.ai_draft, 'Yes, we have it.');
    assert.strictEqual(conv.answer_due_at, null);
  });

  await t.test('a skipped draft is not written again', async () => {
    const { ai_draft_for: messageId, id: conversationId } = await chatOf(7);
    assert.ok(messageId);
    await db('conversations').where({ id: conversationId }).update({ ai_draft: null, ai_draft_for: null });
    const asked = app.ai.calls.length;
    await answerAllForgotten();
    assert.strictEqual(app.ai.calls.length, asked);
  });

  await t.test('after an hour the owner is told instead', async () => {
    await forget(7, { minutesAgo: 90 });
    const asked = app.ai.calls.length;
    app.telegram.calls.length = 0;
    await answerAllForgotten();
    assert.strictEqual(app.ai.calls.length, asked);
    assert.ok(app.telegram.calls.some((c) => c.params.chat_id === '500' && /Do you have shoes\?.*was interrupted/s.test(c.params.text)));
  });

  await t.test('nothing is written when someone has answered meanwhile', async () => {
    await forget(7);
    await db('messages').insert({ conversation_id: (await chatOf(7)).id, role: 'owner', content: 'Yes!' });
    const asked = app.ai.calls.length;
    await answerAllForgotten();
    assert.strictEqual(app.ai.calls.length, asked);
  });

  await t.test('an open page is enough to notice it', async (st) => {
    await write(8, 'Hello?');
    await until(async () => (await chatOf(8)).ai_draft && !(await chatOf(8)).answer_due_at);
    await forget(8);
    const now = performance.now.bind(performance);
    st.mock.method(performance, 'now', () => now() + 60000); // it only looks every 30 seconds
    assert.strictEqual((await app.request('GET', '/api/analytics/waiting', { token })).status, 200);
    await until(async () => (await chatOf(8)).ai_draft);
  });
});
