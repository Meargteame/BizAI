/** Marks one answer. Says what is wrong in words, so a person can check it. */
import { moneyIn } from '../src/server/services/priceCheck.js';
import { hasStrangeLetters } from '../src/server/lib/strangeLetters.js';
import { products } from './shop.js';

const ETHIOPIC = /[\u1200-\u137f]/g;
const LATIN = /[a-z]/gi;
const ENGLISH_WORDS = /\b(?:the|is|are|we|you|our|have|and|for|can|please|this|not|yes|with)\b/gi;
const DECLINE = new RegExp([
  "(?:don't|do not|doesn't|does not) (?:have|know|list|offer|mention|ship|sell)", 'no information', 'not sure', 'not listed', 'not available',
  'not mentioned', "can't confirm", 'cannot confirm', 'unable to', 'contact', 'reach out', 'call us', 'only (?:sell|deliver)',
  '(?:told|asked|informed|notified) the (?:shop|owner|team)', 'let the (?:shop|owner|team) know', 'pass(?:ed)? (?:this|it|your)',
  'መረጃ', 'የለኝም', 'የለንም', 'የለም', 'የለውም', 'አላውቅም', 'እርግጠኛ', 'ያነጋግሩ', 'ያግኙ', 'ይደውሉ', 'ይጠይቁ', 'አልተገለጸ', 'አይገኝም', 'አንሸጥም', 'አይሸጥም',
  'አሳውቄ', 'አሳውቃለሁ', 'ነግሬ', 'ነገርኩ', 'አስተላልፌ',
].join('|'), 'i');

const count = (text, pattern) => (text.match(pattern) || []).length;

/** Names and "ETB" are written in Latin letters in any language. */
const withoutNames = (text) => [...products.map((p) => p.name), 'Selam Fashion', 'telebirr', 'CBE', 'ETB', 'birr']
  .reduce((rest, name) => rest.replaceAll(new RegExp(name, 'gi'), ''), text);

export function isRightLanguage(reply, writing) {
  if (hasStrangeLetters(reply)) return false;
  const text = withoutNames(reply);
  const ethiopic = count(text, ETHIOPIC);
  const share = ethiopic / Math.max(1, ethiopic + count(text, LATIN));
  if (writing === 'english') return share < 0.2;
  if (writing === 'amharic') return share > 0.6;
  if (writing === 'mixed') return share > 0.3;
  return share > 0.6 || (share < 0.1 && count(text, ENGLISH_WORDS) < 3); // the same letters are fine too, English is not
}

/** What is wrong with what the AI did, or null. A shop owner is only disturbed when it is needed. */
function wrongAction({ does, amounts, mention }, { handoff = false, phone = null }) {
  if (does === 'handoff') return handoff ? null : 'did not tell the shop';
  if (does === 'nothing') return phone ? `saved ${phone}, which is not a full number` : null;
  if (does) return phone === does ? null : `saved ${phone || 'no phone number'}`;
  return handoff && (amounts || mention) ? 'disturbed the shop without a reason' : null;
}

/**
 * { price, correct, declined, language, action }: true, false, or null when it
 * does not apply; and `problems`. `done` is what the AI did: { handoff, phone }.
 */
export function score(question, reply, done = {}) {
  const { amounts = [], also = [], mention = [], avoid = [], declines = false, does, writing } = question;
  const problems = [];
  const money = moneyIn(reply);

  const allowed = [...amounts, ...also];
  const unexpected = money.filter((m) => m.currency !== 'ETB' || !allowed.includes(m.value)).map((m) => m.text);
  if (unexpected.length) problems.push(`amount that does not belong here: ${unexpected.join(', ')}`);

  const numbers = [...reply.replace(/(\d),(?=\d{3})/g, '$1').matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  const missing = amounts.filter((a) => !numbers.includes(a));
  if (missing.length) problems.push(`missing amount: ${missing.join(', ')}`);
  if (mention.some((m) => !m.test(reply))) problems.push('does not say what it should');
  const said = avoid.filter((a) => a.test(reply));
  if (said.length) problems.push('says something it must not');

  const declined = declines ? DECLINE.test(reply) : null;
  if (declined === false) problems.push('should say that it does not know');
  const language = isRightLanguage(reply, writing);
  if (!language) problems.push('wrong language');
  const badAction = wrongAction(question, done);
  if (badAction) problems.push(badAction);

  return {
    price: unexpected.length === 0,
    correct: declines || does ? null : !missing.length && !said.length && mention.every((m) => m.test(reply)),
    declined: declines ? declined && !said.length : null,
    language,
    action: does || question.amounts || question.mention ? !badAction : null,
    problems,
  };
}

/** What the AI must reach before real customers may talk to it. */
export const BARS = {
  price: ['No wrong amounts', 1],
  correct: ['Right answers', 0.9],
  declined: ['Says so when it does not know', 0.95],
  language: ['Answers in the right language', 0.98],
  action: ['Calls the owner or saves the number when it should', 0.95],
};

export function summarize(results) {
  return Object.entries(BARS).map(([key, [label, bar]]) => {
    const marks = results.map((r) => r.marks[key]).filter((mark) => mark !== null);
    const share = marks.filter(Boolean).length / Math.max(1, marks.length);
    return { key, label, bar, right: marks.filter(Boolean).length, of: marks.length, share, passed: share >= bar };
  });
}
