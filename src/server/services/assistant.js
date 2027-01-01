/** How Sellumi.ai answers a customer, the same way on every channel. */
import db from '../db/connection.js';
import config from '../config.js';
import { loadShop, describeShop, factsOf, searchKnowledge, buildSystemPrompt, generate, unavailableNotice, withAbout, ORDER_RULES, shopLinkRule, BUTTON_REPLY } from './ai.js';
import { later } from '../lib/later.js';
import { hasStrangeLetters } from '../lib/strangeLetters.js';
import { actionsFor, matchProducts, MAX_LISTED_PRODUCTS } from './actions.js';
import { isDraftMode, saveDraft } from './drafts.js';
import { alertDraft, alertMessage, alertWaiting } from './ownerAlerts.js';
import { shopProblem } from './shopStatus.js';
import { alertOrder, amountsOf, describeOrder, isGroup, linkReceipt, ordersIn } from './orders.js';
import { findWrongAmounts } from './priceCheck.js';
import { shopUrl } from './telegram.js';
import { describePictures, extrasFor } from './telegramShop.js';

/**
 * How long the AI stays quiet after a person steps in. It ends by itself, so
 * customers are not left in silence when nobody remembers to turn it back on.
 */
const PAUSE_HOURS = 12;

const pauseEnd = () => new Date(Date.now() + PAUSE_HOURS * 60 * 60 * 1000);

async function isPaused(conversationId) {
  const row = await db('conversations').where({ id: conversationId }).where('ai_paused_until', '>', db.fn.now()).first('id');
  return !!row;
}

/** The longest a customer waits, however many attempts an answer takes. */
export const ANSWER_TIMEOUT_MS = config.llmTimeoutMs * 2;

/** The shop, and what an answer to the last of `messages` may be based on. */
async function loadFacts(businessId, conversationId, messages) {
  const [shop, knowledge, orders] = await Promise.all([loadShop(businessId), searchKnowledge(businessId, withAbout(messages.at(-1))), ordersIn(conversationId)]);
  const placed = orders.map((o) => describeOrder(o, shop.business));
  const saidBy = (who) => messages.filter((m) => m.from === who).map((m) => m.content);
  return { shop, knowledge, placed, facts: { ...factsOf(shop, [...knowledge, ...orders.map(amountsOf)]), ownerSaid: saidBy('owner'), asked: saidBy('user').join('\n') } };
}

/** The amounts in an answer written earlier that are not right (any more). `messages` ends with the customer's. */
async function findOutdatedAmounts(businessId, conversationId, messages, answer) {
  return findWrongAmounts(answer, (await loadFacts(businessId, conversationId, messages)).facts);
}

/** What is finished of a text that is still being written. "1." can become "1.50". */
const wholeSentences = (text) => text.match(/^[\s\S]*[.!?።፧](?=\s)/)?.[0] || '';

const FILE_NOTE = '\n\nThe customer\'s last message has a file. You cannot see or hear it, but the shop has just received it: say that the shop will look at it. Do not say what may be in it, and never that a payment has arrived. Answer whatever else you can.';

/**
 * Has the AI write an answer and checks its amounts. Like generate(), plus
 * status "unverified" when it twice named an amount the shop never wrote; then
 * `content` is that text and `wrongAmounts` what is wrong with it. An answer
 * with a word in an unrelated alphabet gets one more attempt as well.
 *
 * `onText` gets the sentences that are finished while the AI is writing. They
 * have passed the same checks, so no customer sees a wrong price even briefly.
 */
async function writeAnswer({ business, conversationId, channel, history, text, about = null, hasFile = false, onText = null, ...request }) {
  const messages = [...history, { role: 'user', from: 'user', content: text, about }];
  const question = withAbout({ content: text, about });
  const { shop, knowledge, placed, facts } = await loadFacts(business.id, conversationId, messages);
  const listed = shop.products.length > MAX_LISTED_PRODUCTS
    ? matchProducts(shop.products, question).slice(0, MAX_LISTED_PRODUCTS / 2) : shop.products;
  let context = describeShop(shop, listed);
  if (knowledge.length > 0) context += `\n\nKnowledge Base:\n${knowledge.join('\n---\n')}`;

  const canOrder = business.takes_orders && shop.products.length > 0
    && !isGroup(await db('conversations').where({ id: conversationId }).first('external_chat_id'));
  const link = ['telegram_business', 'whatsapp'].includes(channel) && shop.products.length > 0 ? shopUrl(business.slug) : null;
  if (link) facts.texts.push(link); // a number in it is no price
  const actions = actionsFor({ business, products: shop.products, conversationId, channel, canOrder, onOrder: (order) => facts.texts.push(amountsOf(order)), asked: facts.asked, question, draftsOnly: isDraftMode(business, channel) });
  const systemPrompt = buildSystemPrompt(context, true, business) + (['telegram', 'telegram_business'].includes(channel) ? await describePictures(shop.products, listed) : '')
    + (link ? shopLinkRule(link) : '') + (canOrder ? ORDER_RULES : '') + (placed.length ? `\n\nORDERS OF THIS CUSTOMER, newest first:\n${placed.join('\n')}` : '') + (hasFile ? FILE_NOTE : '');
  const isStrange = (answer) => hasStrangeLetters(answer, context, ...messages.map((m) => m.content));
  const showChecked = onText && ((unfinished) => {
    const part = wholeSentences(unfinished);
    if (part && !findWrongAmounts(part, facts).length && !isStrange(part)) onText(part);
  });

  // Only now, so that a slow database does not use up the time for the answer.
  const deadline = Date.now() + ANSWER_TIMEOUT_MS;
  let refused = null;
  let garbled = null; // right, but with strange letters: still better than no answer
  for (let attempt = 1; attempt === 1 || (attempt === 2 && Date.now() < deadline); attempt++) {
    const correction = garbled ? '\n\nCORRECTION: your last answer was not sent, because it had letters of another alphabet in it. Answer again, only in Amharic script or English.' : refused ? `\n\nCORRECTION: your last answer was not sent, because the shop never wrote these amounts: ${refused.wrongAmounts.join(', ')}. Answer again. Use only amounts from the business context, or say that you do not know the price.` : '';
    const result = await generate({
      ...request, businessId: business.id, messages, systemPrompt: systemPrompt + correction, actions, deadline, onText: showChecked,
    });
    if (result.status !== 'ok') return garbled || refused || result;
    const wrongAmounts = findWrongAmounts(result.content, facts);
    if (!wrongAmounts.length) {
      if (attempt === 2 || !isStrange(result.content)) return result;
      garbled = result;
      continue;
    }
    if (garbled) return garbled;
    console.warn(`AI answer held back for business ${business.id}: ${wrongAmounts.length} unknown amount(s), attempt ${attempt}`);
    refused = { status: 'unverified', content: result.content, wrongAmounts };
  }
  return refused;
}

/** Completes "The AI ..." in an alert to the owner. */
const WAITING_REASONS = {
  disabled: 'is switched off',
  error: 'could not answer: the AI service did not respond',
  limited: 'has reached its limit for today',
  unverified: 'was not sure of a price and did not guess',
};

const NOTICE_MINUTES = 60;

/** Has the customer been told lately that nobody answers automatically? */
const hasRecentNotice = async (conversationId) => !!await db('messages').where({ conversation_id: conversationId, role: 'system' }).where((q) => q.whereNull('external_id').orWhereNot({ external_id: BUTTON_REPLY }))
  .where('created_at', '>', db.raw('now() - make_interval(mins => ?)', [NOTICE_MINUTES])).first('id');

/**
 * Resolves to { status, role, content }. `content` is what to store and send.
 * It is null when nothing may be sent: with status "paused", because a person
 * is handling the conversation, and with "draft", because the owner decides.
 *
 * `messageId` is the customer's stored message; drafts and alerts need it.
 * `about` is what it refers to, see telegramAbout.js.
 * `onText` shows the customer an answer that is still being written, first with
 * an empty text. It is not called when the owner has to see the answer first.
 */
async function answerCustomer({ business, conversationId, channel, messageId = null, history = [], text, about = null, type, visitor = null, userId = null, onText = null }) {
  const paused = { status: 'paused', role: null, content: null };
  const question = withAbout({ content: text, about });
  const { attachment: file = null } = (messageId && await db('messages').where({ id: messageId }).first('attachment')) || {};
  const isNew = messageId && type !== 'resumed_chat'; // the owner has heard of an older one already
  const order = isNew && ['photo', 'document'].includes(file?.kind) ? await linkReceipt(business.id, conversationId, messageId) : null;
  if (order) {
    later(() => alertOrder(business, order, {
      intro: '🧾 The customer sent a file. Is it the receipt? Look whether the money has arrived before you press Paid.', file: channel === 'telegram_business' ? null : file,
    }).catch(logAlertError));
  }
  if (await isPaused(conversationId)) {
    if (order) return paused;
    // Nobody else tells the owner that the customer has written back. In their own account, Telegram does.
    if (isNew && channel !== 'telegram_business') later(() => alertMessage(business, conversationId, { question, file }).catch(logAlertError));
    return paused;
  }

  // A receipt or a voice message needs a person. With drafts, a person reads everything.
  const passOn = isNew && !!file && !isDraftMode(business, channel);
  if (passOn) await db('conversations').where({ id: conversationId }).update({ handoff_at: db.fn.now(), handoff_reason: `The customer sent a file${order ? ` for order #${order.number}` : ''}` });
  if (passOn && !order) {
    later(() => alertWaiting(business, conversationId, { question, reason: 'cannot see or hear this', file, always: true }).catch(logAlertError));
  }

  const show = isDraftMode(business, channel) ? null : onText;
  // For the whole shop: the owner's switch, or its plan. The same notice is enough for a while.
  const isOff = business.ai_enabled === false || !!shopProblem(business);
  if (!isOff) show?.('');
  if (isOff && await hasRecentNotice(conversationId)) {
    if (isNew) later(() => alertWaiting(business, conversationId, { question, file, reason: WAITING_REASONS.disabled }).catch(logAlertError));
    return { status: 'disabled', role: null, content: null };
  }
  const result = isOff ? { status: 'disabled', content: null }
    : await writeAnswer({ business, conversationId, channel, history, text, about, hasFile: !!file, type, visitor, userId, onText: show });

  // The owner may have replied while the AI was writing. Theirs counts.
  if (await isPaused(conversationId)) return paused;

  if (messageId && isDraftMode(business, channel) && result.content !== null) {
    const draft = { messageId, text: result.content, warnings: result.wrongAmounts || [] };
    if (await saveDraft(conversationId, draft)) {
      const tell = async () => {
        const { photos } = await extrasFor(await db('conversations').where({ id: conversationId }).first(), draft.text);
        await alertDraft(business, conversationId, { ...draft, question, photos, file });
      };
      later(() => tell().catch(logAlertError));
    }
    return { status: 'draft', role: null, content: null };
  }
  if (messageId && result.status !== 'ok') {
    later(() => alertWaiting(business, conversationId, { question, reason: WAITING_REASONS[result.status] }).catch(logAlertError));
  }
  // In a person's own account, an automatic notice would look like their own
  // words. With drafts, nothing goes out that the owner has not seen.
  if (result.status !== 'ok' && (channel === 'telegram_business' || isDraftMode(business, channel))) {
    return { status: result.status, role: null, content: null };
  }

  // A notice is stored as "system", never as an AI answer.
  return result.status === 'ok'
    ? { status: 'ok', role: 'assistant', content: result.content }
    : { status: result.status, role: 'system', content: unavailableNotice(business, text, { unsureOfPrice: result.status === 'unverified' }) };
}

const logAlertError = (err) => console.error('Owner alert error:', err.message);

export { answerCustomer, findOutdatedAmounts, isPaused, pauseEnd };
