/**
 * What an answer in Telegram has besides its text: the product's pictures and,
 * in the shop's own bot, buttons. Also what happens when a button is pressed,
 * here or in the shop that opens inside Telegram (a Mini App).
 *
 * "Order" opens the shop at that product, or starts a chat about it. See
 * orders.js for what happens then. Nothing is paid here.
 */
import crypto from 'node:crypto';
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { findOrCreateContact, findOrCreateConversation } from '../lib/channels.js';
import { later } from '../lib/later.js';
import { isUuid } from '../lib/tenant.js';
import { safeEqual } from '../lib/webhookAuth.js';
import { BUTTON_REPLY, withAbout } from './ai.js';
import { storePhone } from './contacts.js';
import { clearDraft } from './drafts.js';
import { alertOrder, customerText, itemLine, placeOrder, readItems } from './orders.js';
import { alertWaiting } from './ownerAlerts.js';
import { publicPicture, withPictures } from './productImages.js';
import { keyOf } from './productImport.js';
import * as telegram from './telegram.js';
import { findProduct, rememberVisit } from './telegramAbout.js';

const TWICE_MINUTES = 10; // the same button again is only another press, not another request
const ASKS_FOR_PICTURE = /photo|picture|image|(?<![a-z])(?:pics?|foto|sil)(?![a-z])|ፎቶ|ምስል|ስዕል|ሥዕል/i;

/** The products whose full names are in a text. "Galaxy S23" is not in "Galaxy S23 Ultra". */
function namedIn(products, text) {
  // Amharic endings are written right behind an English name: "Leather shoesን"
  let rest = ` ${keyOf(text.replace(/(?<=[a-z\d])(?=[\u1200-\u137F])/gi, ' '))} `;
  return [...products].sort((a, b) => b.name.length - a.name.length).filter((product) => {
    const name = ` ${keyOf(product.name)} `;
    if (!rest.includes(name)) return false;
    rest = rest.replaceAll(name, ' | ');
    return true;
  });
}

/** The one product an answer is about, or null. */
export function productIn(products, answer, question) {
  const inAnswer = namedIn(products, answer);
  const found = inAnswer.length ? inAnswer : namedIn(products, question);
  return found.length === 1 ? found[0] : null;
}

/** The buttons under what the shop's bot says. A `product` can have `pictures`. */
export function shopButtons(business, product = null) {
  const canOpen = config.publicUrl.startsWith('https://'); // Telegram opens nothing else
  const order = product && canOpen ? { web_app: { url: `${telegram.shopUrl(business.slug)}?product=${product.id}` } } : { callback_data: product ? `order:${product.id}` : 'order' };
  return { inline_keyboard: [
    [
      ...(business.takes_orders ? [{ text: '🛒 Order', ...order }] : []),
      ...(canOpen ? [{ text: '🛍 See prices', web_app: { url: telegram.shopUrl(business.slug) } }] : []),
    ],
    [
      ...(product?.pictures?.length > 1 ? [{ text: '📷 More photos', callback_data: `photos:${product.id}` }] : []),
      { text: '💬 Talk to the shop', callback_data: 'talk' },
    ],
  ] };
}

const addressesFor = (product) => product.pictures.map(publicPicture).filter(Boolean);

/**
 * { image_url, photos, reply_markup } for the AI's answer in `conv`. Any of them
 * can be missing. The first picture of a product comes once in a chat. All of
 * them come when the customer asks for pictures.
 */
export async function extrasFor(conv, answer) {
  if (!['telegram', 'telegram_business'].includes(conv.channel)) return {};
  const [business, products, asked] = await Promise.all([
    db('businesses').where({ id: conv.business_id }).first('id', 'slug', 'takes_orders'),
    db('products').where({ business_id: conv.business_id, }).select('id', 'name', 'image_url', 'is_available'),
    db('messages').where({ conversation_id: conv.id, role: 'user' }).orderBy('created_at', 'desc').first('content', 'about'),
  ]);
  const question = asked ? withAbout(asked) : '';
  // Among all products, so that an answer about a sold out "S23 Ultra" is not taken for the "S23"
  const about = productIn(products, answer, question);
  const product = about?.is_available ? about : null;
  // Telegram only opens the shop from a private chat, and in the owner's own
  // account buttons would look odd. A group's number is negative.
  const isBotChat = conv.channel === 'telegram' && !String(conv.external_chat_id).startsWith('-');
  const wantsAll = ASKS_FOR_PICTURE.test(asked?.content || '');
  const pictures = product ? (await withPictures([product]))[0].pictures : [];
  const extras = isBotChat ? { reply_markup: shopButtons(business, product && { ...product, pictures: wantsAll ? [] : pictures }) } : {};

  const photos = addressesFor({ pictures }).slice(0, wantsAll ? pictures.length : 1);
  if (!photos.length || (photos.length === 1 && !telegram.canBeCaption(answer))) return extras;
  const seen = !wantsAll && await db('messages').where({ conversation_id: conv.id, image_url: product.image_url }).first('id');
  return seen ? extras : { ...extras, photos, image_url: product.image_url };
}

export const hasPicture = (product) => product.is_available && !!publicPicture(product.image_url);

/** For the AI, which cannot see or send pictures itself. `listed` are the products it is told about. */
export async function describePictures(products, listed) {
  if (!products.some(hasPicture)) return '';
  const names = (await withPictures(listed.filter(hasPicture))).map((p) => (p.pictures.length > 1 ? `${p.name} (${p.pictures.length} pictures)` : p.name));
  const others = listed.length < products.length
    ? 'For any other product, look with find_product first: it says whether there is a picture.' : 'For other products, say that you have no picture.';
  return `\n\nPICTURES: A picture is sent together with your answer by itself when the answer is about only one product and has its name exactly as in the list. ${names.length ? `There are pictures of: ${names.join('; ')}. ` : ''}When a customer asks for pictures of such a product, all its pictures are sent: answer in one sentence with that name, and do not say that you cannot send pictures. ${others}`;
}

/** The private chat of a person with the shop's bot. `about` is the first thing they want. */
async function openChat(business, person, about) {
  const { customerId, leadId } = await findOrCreateContact({
    businessId: business.id, channel: 'telegram', externalId: String(person.id),
    name: [person.first_name, person.last_name].filter(Boolean).join(' ').slice(0, 255) || person.username || 'Telegram Contact',
    notes: person.username ? `Telegram handle: @${person.username}` : null,
    interest: about.slice(0, 160), captureLead: business.ai_can_capture_leads,
  });
  return findOrCreateConversation({
    businessId: business.id, channel: 'telegram', chatId: String(person.id), customerId, leadId, title: about.slice(0, 80),
  });
}

/** The customer's chat on the page. `wantedId` is the one their browser knows, or the ID it has chosen for a new one. */
async function openPageChat(business, wantedId, title) {
  const id = isUuid(wantedId) ? wantedId : crypto.randomUUID();
  const mine = () => db('conversations').where({ id, business_id: business.id, channel: 'web_widget', is_public: true }).first('id');
  if (await mine()) return id;
  const row = { business_id: business.id, channel: 'web_widget', title, status: 'open', is_public: true };
  await db('conversations').insert({ ...row, id }).onConflict('id').ignore();
  return await mine() ? id : (await db('conversations').insert(row).returning('id'))[0].id; // the ID belongs to another chat
}

/**
 * An order from the shop's form. `person` is null on the chat page, where the
 * customer is only known by what they write. `details` has a normalized phone.
 * Resolves to { sent, number, conversation_id }; `sent` is false when the bot
 * cannot write to them yet.
 */
export async function orderFromForm(business, person, wanted, details, chatId = null) {
  const lines = await readItems(business, wanted);
  const summary = lines.map((l) => itemLine({ ...l, price: null })).join('\n');
  const conversationId = person ? await openChat(business, person, `Order: ${summary}`)
    : await openPageChat(business, chatId, `Order: ${summary}`.slice(0, 80));
  await storePhone(business.id, conversationId, { phone: details.phone, name: details.name, interest: `Order: ${summary}`.slice(0, 500) });
  const conv = await db('conversations').where({ id: conversationId }).first();
  const { order, isNew } = await placeOrder(business, conv, lines, details);
  if (!isNew) return { sent: true, number: order.number, conversation_id: person ? null : conversationId }; // pressed twice

  const reply = await customerText(business, order, 'placed', person?.language_code);
  const asks = ['I want to order:', summary, `Phone: ${details.phone}`, details.address && `Address: ${details.address}`, details.note].filter(Boolean).join('\n');
  const stored = await db.transaction(async (trx) => {
    const add = async (role, content, external_id = null) => (await trx('messages')
      .insert({ conversation_id: conversationId, role, content, external_id, created_at: trx.raw('clock_timestamp()') }).returning('id'))[0].id;
    await add('user', asks);
    return add('system', reply, BUTTON_REPLY);
  });
  await clearDraft(conversationId); // it answers what came before
  later(() => alertOrder(business, order).catch((err) => console.error('Owner alert error:', err.message)));
  if (!person) return { sent: true, number: order.number, conversation_id: conversationId };
  try {
    const { confirmed } = await telegram.sendMessage(business.id, String(person.id), reply);
    if (!confirmed) await db('messages').where({ id: stored }).update({ delivery: 'unconfirmed' });
    return { sent: true, number: order.number, conversation_id: null };
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    await db('messages').where({ id: stored }).del(); // they never got it
    return { sent: false, number: order.number, conversation_id: null };
  }
}

/**
 * A customer wants to order or to talk to the shop. The shop is told, and the
 * bot says what to write next. `person` is Telegram's data about the customer,
 * whose private chat with the bot has the same number. Resolves to whether the
 * bot could write to them.
 */
async function startRequest(business, person, kind, product = null) {
  const [asks, reply, reason] = kind === 'talk' ? [
    'I want to talk to the shop',
    `${business.name} can see that you would like to talk. Write here what it is about, and they will answer in this chat.`,
    'wants to talk to the shop',
  ] : [
    product ? `I want to order: ${product.name}` : 'I want to order something',
    `${product ? `You would like ${product.name}.` : 'What would you like to order?'} Please write how many, your phone number, and the address if you want it delivered. ${business.name} will answer in this chat. Nothing is ordered until they confirm it.`,
    `wants to order${product ? `: ${product.name}` : ''}`,
  ];
  const conversationId = await openChat(business, person, asks);

  const stored = await db.transaction(async (trx) => {
    const { handoff_at } = await trx('conversations').where({ id: conversationId }).forUpdate().first('handoff_at');
    const last = await trx('messages').where({ conversation_id: conversationId }).orderBy('created_at', 'desc')
      .first('role', 'content', trx.raw('created_at > now() - make_interval(mins => ?) as is_recent', [TWICE_MINUTES]));
    if (handoff_at && last?.role === 'system' && last.content === reply && last.is_recent) return null; // pressed twice
    const add = async (role, content, external_id = null) => (await trx('messages')
      .insert({ conversation_id: conversationId, role, content, external_id, created_at: trx.raw('clock_timestamp()') }).returning('id'))[0].id;
    await add('user', asks);
    const id = await add('system', reply, BUTTON_REPLY);
    await trx('conversations').where({ id: conversationId }).update({ handoff_at: trx.fn.now(), handoff_reason: `The customer ${reason}`, updated_at: new Date() });
    await trx('analytics_events').insert({
      business_id: business.id, event_type: 'customer_inquiry', event_data: JSON.stringify({ channel: 'telegram', conversation_id: conversationId }),
    });
    return id;
  });
  if (!stored) return true;
  await clearDraft(conversationId); // it answers what came before
  later(() => alertWaiting(business, conversationId, { question: asks, reason: `passed this on to you: the customer ${reason}` })
    .catch((err) => console.error('Owner alert error:', err.message)));
  try {
    const { confirmed } = await telegram.sendMessage(business.id, String(person.id), reply);
    if (!confirmed) await db('messages').where({ id: stored }).update({ delivery: 'unconfirmed' });
    return true;
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    await db('messages').where({ id: stored }).del(); // they never got it
    return false;
  }
}

/** The customer's order from the Mini App, or null when the product is not sold (any more). */
export async function order(business, person, productId) {
  const product = await findProduct(business.id, productId);
  return product ? { sent: await startRequest(business, person, 'order', product) } : null;
}

export const askAbout = (product) => `What would you like to know about ${product.name}?`;

/** "Ask a question" about a product in the Mini App. Null when the product is not sold (any more). */
export async function ask(business, person, productId) {
  const product = await findProduct(business.id, productId);
  if (!product) return null;
  await rememberVisit(business.id, person.id, product.id);
  try {
    await telegram.sendMessage(business.id, String(person.id), askAbout(product), { reply_markup: shopButtons(business, product) });
    return { sent: true };
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    return { sent: false };
  }
}

/** Someone wants to see all pictures of a product. Resolves to what went wrong, or to an empty text. */
async function showPictures(business, botId, person, productId) {
  const product = await findProduct(business.id, productId);
  if (!product) return GONE;
  const sent = await telegram.sendPictures(await telegram.tokenFor(business.id, botId), { chat_id: person.id }, addressesFor(product));
  return sent ? '' : 'The photos could not be sent. Please try again.';
}

const GONE = 'This product is not available any more.';
const BUTTON = /^(?:(talk|order)|(order|photos):([0-9a-f-]{36}))$/;
export const isShopButton = (query) => BUTTON.test(query.data);

/** Someone pressed a button of shopButtons(). */
export async function handleShopButton(business, botId, query) {
  const answer = (text, isProblem = false) => telegram.callBot(business.id, botId, 'answerCallbackQuery', { callback_query_id: query.id, text, show_alert: isProblem });
  const { from, message } = query;
  if (!Number.isSafeInteger(from?.id) || message?.chat?.id !== from.id) return answer('Please write to the bot directly.', true);
  const [, kind, wanted, productId] = query.data.match(BUTTON);
  if (wanted === 'photos') {
    const problem = await showPictures(business, botId, from, productId);
    return answer(problem, !!problem);
  }
  if (wanted === 'order') {
    const result = await order(business, from, productId);
    return result ? answer('The shop can see it') : answer(GONE, true);
  }
  await startRequest(business, from, kind);
  return answer('The shop can see it');
}

const MAX_AGE_HOURS = 24;

/**
 * The person using the Mini App, or null. Telegram signs `initData` with the
 * token of the bot that opened it, so it cannot come from another shop's bot.
 */
export function readInitData(initData, token) {
  if (typeof initData !== 'string' || initData.length > 8000) return null;
  const fields = new URLSearchParams(initData);
  const hash = fields.get('hash');
  fields.delete('hash');
  const signed = [...fields].map(([key, value]) => `${key}=${value}`).sort().join('\n');
  const key = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  if (!hash || !safeEqual(hash, crypto.createHmac('sha256', key).update(signed).digest('hex'))) return null;
  if (!(Number(fields.get('auth_date')) > Date.now() / 1000 - MAX_AGE_HOURS * 3600)) return null;
  try {
    const user = JSON.parse(fields.get('user'));
    return Number.isSafeInteger(user?.id) && !user.is_bot ? user : null;
  } catch {
    return null;
  }
}
