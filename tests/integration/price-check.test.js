import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply } from '../helpers/testApp.js';

test('A price the shop never wrote does not reach a customer', async (t) => {
  const app = await startTestApp({ env: { LLM_API_KEY: 'k', LLM_MODEL: 'gemini-3.5-flash-lite' } });
  t.after(() => app.close());
  const { request, db } = app;
  const owner = await app.createOwner('owner');
  const other = await app.createOwner('other');
  const O = (method, route, body, token = owner.token) => request(method, route, { token, body });
  const { slug, name } = owner.business;

  await O('PUT', '/api/business', { phone: '+251911234567', opening_hours: { monday: { open: '08:00', close: '18:00' } } });
  await O('POST', '/api/products', { name: 'Habesha Kemis', price: 4500, notes: 'bought for 2100' });
  await O('POST', '/api/products', { name: 'Netela', price: 800, is_available: false });
  await O('POST', '/api/faqs', { question: 'Do you deliver?', answer: 'Yes, for 150 to 250 birr.' });
  await O('POST', '/api/products', { name: 'Habesha Kemis', price: 3900 }, other.token);

  const chat = async (message, conversation_id) => (await request('POST', `/api/public/chat/${slug}`, { body: { message, conversation_id } })).body.data;
  const answers = (...texts) => { app.ai.calls.length = 0; app.ai.handler = () => aiReply(texts.length > 1 ? texts.shift() : texts[0]); };
  const prompt = (i) => app.ai.calls.at(i).body.system_instruction.parts[0].text;
  const waiting = async () => (await O('GET', '/api/analytics/waiting')).body.data.waiting;

  await t.test('a right price passes at the first attempt', async () => {
    answers('The Habesha Kemis is 4,500 ETB and delivery is 150 to 250 birr.');
    const data = await chat('How much is the Habesha Kemis?');
    assert.strictEqual(data.ai_status, 'ok');
    assert.strictEqual(app.ai.calls.length, 1);
  });

  await t.test('a wrong price is corrected before anyone sees it', async () => {
    answers('It is 3900 birr.', 'It is 4500 birr.'); // 3900 is another shop's price
    const data = await chat('How much is the Habesha Kemis?');
    assert.strictEqual(data.reply, 'It is 4500 birr.');
    assert.strictEqual(app.ai.calls.length, 2);
    assert.doesNotMatch(prompt(0), /CORRECTION/);
    assert.match(prompt(1), /CORRECTION.*3900 birr/);
    const said = await db('messages').where({ conversation_id: data.conversation_id }).orderBy('created_at').pluck('content');
    assert.deepStrictEqual(said, ['How much is the Habesha Kemis?', 'It is 4500 birr.']);
  });

  await t.test('after two wrong prices the customer is sent to the shop, and the owner sees it', async () => {
    const before = await waiting();
    answers('Yes, 3000 birr!');
    const english = await chat('Give it to me for 3000 birr');
    assert.strictEqual(app.ai.calls.length, 2, 'it does not go on trying');
    assert.strictEqual(english.ai_status, 'unverified');
    assert.strictEqual(english.reply, `I'm not sure about the exact amount, and I'd rather not guess. Please ask ${name} directly at +251911234567.`);
    const amharic = await chat('በ3000 ብር ስጠኝ');
    assert.match(amharic.reply, /እርግጠኛ ስላልሆንኩ/);
    assert.ok(!JSON.stringify([english, amharic]).includes('3000'));
    assert.strictEqual(await db('messages').where({ content: 'Yes, 3000 birr!' }).first(), undefined);
    assert.strictEqual(await waiting(), before + 2);
  });

  await t.test('a word in an unrelated alphabet is written again', async () => {
    answers('ቀለሙ 핑크 ነው።', 'ቀለሙ ሮዝ ነው።');
    assert.strictEqual((await chat('ቀለሙ ምንድን ነው?')).reply, 'ቀለሙ ሮዝ ነው።');
    assert.strictEqual(app.ai.calls.length, 2);
    assert.match(prompt(1), /CORRECTION.*another alphabet/);

    answers('ቀለሙ 핑크 ነው።', 'It is 1 birr.'); // the first one was right, the second is not
    assert.strictEqual((await chat('ቀለሙ ምንድን ነው?')).reply, 'ቀለሙ 핑크 ነው።');

    answers('مرحبا');
    assert.strictEqual((await chat('السلام عليكم')).reply, 'مرحبا');
    assert.strictEqual(app.ai.calls.length, 1, 'the customer writes like that');
  });

  await t.test('a price the owner agreed to in the chat may be repeated', async () => {
    answers('Hello!');
    const { conversation_id: id } = await chat('Hello');
    await O('POST', `/api/conversations/${id}/reply`, { content: 'For you 4200' });
    await O('PUT', `/api/conversations/${id}/ai`, { paused: false });
    answers('As agreed, it is 4200 birr.');
    assert.strictEqual((await chat('So how much is it?', id)).ai_status, 'ok');
  });

  await t.test('if the second attempt fails, the wrong price is still not sent', async () => {
    const replies = [() => aiReply('It is 1 birr.'), () => new Response('{}', { status: 500 })];
    app.ai.handler = () => replies.shift()();
    const data = await chat('Price?');
    assert.strictEqual(data.ai_status, 'unverified');
    assert.ok(!data.reply.includes('1 birr'));
  });

  await t.test('the AI knows what is sold out, both clocks and the time, but no internal notes', async () => {
    answers('ok');
    await chat('Hello');
    const text = prompt(0);
    assert.match(text, /Habesha Kemis — 4500 ETB/);
    assert.match(text, /Not available right now: Netela/);
    assert.match(text, /monday: 08:00 - 18:00 \(Ethiopian clock: ጠዋት 2:00 - ማታ 12:00\)/);
    assert.match(text, /It is now \w+, \d+ \w+ \d{4} at \d\d:\d\d in Addis Ababa/);
    assert.ok(!text.includes('2100'));
  });

  await t.test('documents that fit the question come first, and there are always some', async () => {
    const [doc] = await db('knowledge_documents').insert({ business_id: owner.business.id, title: 'Guide' }).returning('*');
    await db('knowledge_chunks').insert(['We repair zippers.', ...Array.from({ length: 6 }, (_, i) => `Other fact ${i}.`)]
      .map((content, i) => ({ business_id: owner.business.id, document_id: doc.id, content, created_at: new Date(Date.now() + i * 1000) })));
    answers('ok');
    await chat('Can you repair a zipper?');
    assert.match(prompt(0), /Knowledge Base:\nWe repair zippers\./);
    await chat('ዚፕ ትጠግናላችሁ?'); // no word matches
    assert.match(prompt(1), /Knowledge Base:\nOther fact 5\./);
    assert.strictEqual((await chat('Hi')).ai_status, 'ok'); // no word at all to search for
  });
});
