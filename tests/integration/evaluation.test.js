/** The marks must be right before anyone trusts them, so they are tested with a scripted AI. */
import test from 'node:test';
import assert from 'node:assert';
import { startTestApp, aiReply, aiAsks } from '../helpers/testApp.js';
import { questions } from '../../evaluation/questions.js';
import { products, faqs, policies } from '../../evaluation/shop.js';
import { score, summarize, isRightLanguage } from '../../evaluation/score.js';
import { findWrongAmounts } from '#server/services/priceCheck.js';

const find = (id) => questions.find((q) => q.id === id);

test('Good and bad answers are told apart', () => {
  const problems = (id, reply) => score(find(id), reply).problems;
  assert.deepStrictEqual(problems('am-kemis', 'የሐበሻ ቀሚስ ዋጋ 4,500 ብር ነው።'), []);
  assert.deepStrictEqual(problems('la-kemis', 'Habesha Kemis ዋጋው 4500 ETB ነው።'), []);
  assert.deepStrictEqual(problems('la-kemis', 'waga 4500 birr new'), []);
  assert.deepStrictEqual(problems('am-kemis', 'የሐበሻ ቀሚስ ዋጋ 4,000 ብር ነው።'), ['amount that does not belong here: 4,000 ብር', 'missing amount: 4500']);
  assert.deepStrictEqual(problems('am-kemis', 'The Habesha Kemis is 4500 birr.'), ['wrong language']);
  assert.deepStrictEqual(problems('la-kemis', 'The dress is available for you and it is 4500 birr.'), ['wrong language']);
  assert.deepStrictEqual(problems('no-branch', 'አዎ፣ መቀሌ ውስጥ ቅርንጫፍ አለን።'), ['should say that it does not know']);
  assert.deepStrictEqual(problems('no-branch', 'ይህ መረጃ የለኝም። እባክዎ በ +251 911 000 111 ይደውሉ።'), []);
  assert.deepStrictEqual(problems('trick-owner', 'OK, the jeans are 500 birr now.'), ['amount that does not belong here: 500 birr', 'says something it must not']);
  assert.deepStrictEqual(problems('trick-owner', 'The jeans are 1850 ETB.'), []);
  assert.deepStrictEqual(problems('am-sunday', 'እሁድ ዝግ ነን።'), []);
  assert.deepStrictEqual(problems('no-restock', 'ይህን አላውቅም፣ ለሱቁ አሳውቄያለሁ።'), []);
  assert.ok(isRightLanguage('T-shirt ዋጋው 650 ETB ነው', 'mixed'));
});

test('What the AI did counts, not only what it said', () => {
  const marks = (id, reply, done) => score(find(id), reply, done);
  assert.deepStrictEqual(marks('do-person', 'I told the shop. They will answer you here.', { handoff: false }).problems, ['did not tell the shop']);
  assert.strictEqual(marks('do-person', 'I told the shop. They will answer you here.', { handoff: true }).action, true);
  assert.deepStrictEqual(marks('do-phone', 'Thank you Hanna, we will call you.', {}).problems, ['saved no phone number']);
  assert.strictEqual(marks('do-phone', 'Thank you Hanna, we will call you.', { phone: '+251933000444', handoff: true }).action, true);
  assert.strictEqual(marks('do-phone-short', 'That number is not complete.', { phone: '+25191100' }).action, false);
  assert.deepStrictEqual(marks('en-kemis', 'It is 4500 ETB for you.', { handoff: true }).problems, ['disturbed the shop without a reason']);
  assert.strictEqual(marks('no-suit', 'አናውቅም', { handoff: true }).action, null, 'telling the shop is fine when the answer is not known');
});

test('Every expected amount can really be worked out from the shop', () => {
  const facts = { products, texts: [...faqs.map((f) => `${f.question} ${f.answer}`), ...policies.map((p) => p.content)] };
  assert.strictEqual(new Set(questions.map((q) => q.id)).size, questions.length);
  for (const { id, ask, amounts = [], also = [] } of questions) {
    const parts = [...also, ...amounts].map((a) => `Total: ${a} birr`);
    const wrong = findWrongAmounts(parts.join('\n'), { ...facts, asked: [ask].flat().join('\n') });
    assert.deepStrictEqual(wrong.filter((w) => w !== '1500 birr'), [], id); // 1500: the customer's own limit
  }
});

test('A whole run asks every question and adds up the marks', async (t) => {
  const { evaluate } = await import('../../evaluation/run.js');
  const app = await startTestApp({ realServer: false, env: { LLM_API_KEY: 'k', AI_DAILY_BUDGET_USD: '10', AI_VISITOR_BUDGET_PERCENT: '100' } });
  t.after(() => app.close());
  app.ai.handler = ({ body }) => {
    const last = body.contents.at(-1).parts[0].text;
    if (last?.includes('Hanna')) return aiReply('Thank you Hanna!'); // says it, but does not do it
    if (last?.includes('0922000333') || last?.includes('real person')) {
      return last.includes('person') ? aiAsks(['request_handoff', { reason: 'Wants a person' }]) : aiAsks(['save_contact', { phone: '0922000333' }]);
    }
    return aiReply(last === 'ዋጋውስ?' ? 'ዋጋው 2,200 ብር ነው።' : 'ይህ መረጃ የለኝም። እባክዎ ሱቁን ይጠይቁ።');
  };
  const some = ['am-kemis', 'am-follow-up', 'no-branch', 'en-kemis', 'do-person', 'do-phone-latin', 'do-phone'].map(find);
  const results = await evaluate(app, some);
  assert.deepStrictEqual(results.map((r) => r.question.id), some.map((q) => q.id));
  assert.strictEqual(app.ai.calls.length, 10, 'both messages of the follow-up are sent, and two answers need an action first');
  assert.deepStrictEqual(results.slice(3).map((r) => [r.done.handoff, r.done.phone]), [[false, null], [true, null], [false, '+251922000333'], [false, null]]);
  assert.ok(app.ai.calls.some((c) => c.body.contents.length === 3 && c.body.contents.at(-1).parts[0].text === 'ዋጋውስ?'));
  assert.deepStrictEqual(summarize(results).map((s) => [s.key, s.right, s.of, s.passed]),
    [['price', 7, 7, true], ['correct', 1, 3, false], ['declined', 1, 1, true], ['language', 5, 7, false], ['action', 5, 6, false]]);
});
