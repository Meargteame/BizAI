/** Messages from the platform's or the shop's bot to its owner: a draft to approve, or a customer who needs them. */
import crypto from 'node:crypto';
import config from '../config.js';
import db from '../db/connection.js';
import { safeEqual } from '../lib/webhookAuth.js';
import { rateLimit } from '../rateLimit.js';
import * as telegram from './telegram.js';

const LINK_MINUTES = 15;
const QUIET_MINUTES = 10; // for one conversation, except for drafts
const FORMS_AN_HOUR = 10; // alerts about the public forms, for one shop
const CHANNEL_NAMES = { web_widget: 'chat page', telegram: 'Telegram bot', telegram_business: 'your Telegram', whatsapp: 'WhatsApp' };

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : text);

const signature = (businessId, botId, expires) => crypto.createHmac('sha256', config.channelWebhookSecret)
  .update(`owner-alerts:${businessId}:${botId}:${expires}`).digest('hex').slice(0, 32);

/** Opening this link in Telegram proves that the person is signed in here as the owner. */
export function alertLink(businessId, { botId, username }) {
  const expires = Math.floor(Date.now() / 60000 + LINK_MINUTES).toString(36);
  return `https://t.me/${username}?start=alerts_${expires}_${signature(businessId, botId, expires)}`;
}

/** Handles "/start alerts_…". Resolves to whether the code was right. */
export async function acceptAlertLink(businessId, botId, payload, message) {
  const [, expires, sent] = payload.match(/^alerts_([0-9a-z]{1,10})_([0-9a-f]{32})$/) || [];
  if (!expires || parseInt(expires, 36) < Date.now() / 60000 || !safeEqual(sent, signature(businessId, botId, expires))) return false;
  if (message.chat.type !== 'private' || message.chat.id !== message.from.id) return false; // never into a group
  await db('businesses').where({ id: businessId }).update({ owner_chat_id: String(message.chat.id), owner_bot_id: botId });
  return true;
}

/** Resolves to whether it was delivered. Never throws: an alert is only an extra. */
async function tellOwner(business, text, buttons) {
  if (!business.owner_chat_id) return false;
  const { ok, code } = await telegram.callBot(business.id, business.owner_bot_id, 'sendMessage', {
    chat_id: business.owner_chat_id, text: telegram.fit(text), reply_markup: { inline_keyboard: buttons },
  });
  // The owner blocked the bot, or the shop has another bot now.
  if (code === 403) await db('businesses').where({ id: business.id, owner_chat_id: business.owner_chat_id }).update({ owner_chat_id: null, owner_bot_id: null });
  return ok;
}

const openButton = (conv, text) => ({ text, url: `${config.publicUrl}/conversations?chat=${conv.id}` });

async function heading(conv) {
  const customer = conv.customer_id && await db('customers').where({ id: conv.customer_id, business_id: conv.business_id }).first('name');
  return `${customer?.name || 'A customer'} (${CHANNEL_NAMES[conv.channel] || conv.channel})`;
}

export async function alertDraft(business, conversationId, { messageId, question, text, warnings, photo = null }) {
  if (!business.owner_chat_id) return;
  const conv = await db('conversations').where({ id: conversationId, business_id: business.id }).first();
  const check = warnings.length ? `\n\n⚠️ Check first: ${warnings.join(', ')} is not in your price list.` : '';
  await tellOwner(business, `${await heading(conv)}:\n${cut(question, 800)}\n\nDraft answer:\n${cut(text, 2500)}${photo ? `\n\n🖼 With this picture: ${photo}` : ''}${check}`, [
    [{ text: '✅ Send', callback_data: `send:${messageId}` }, { text: 'Skip', callback_data: `skip:${messageId}` }],
    [openButton(conv, '✏️ Edit in Sellumi.ai')],
  ]);
}

/** `reason` completes the sentence "The AI ...". */
export async function alertWaiting(business, conversationId, { question, reason }) {
  if (!business.owner_chat_id) return;
  // One statement, so that messages arriving together cause one alert.
  const [conv] = await db('conversations').where({ id: conversationId, business_id: business.id })
    .where((q) => q.whereNull('owner_alerted_at').orWhere('owner_alerted_at', '<', db.raw('now() - make_interval(mins => ?)', [QUIET_MINUTES])))
    .update({ owner_alerted_at: db.fn.now() }).returning('*');
  if (!conv) return;
  await tellOwner(business, `🔔 ${await heading(conv)} needs you:\n${cut(question, 1500)}\n\nThe AI ${reason}.`, [[openButton(conv, 'Answer in Sellumi.ai')]]);
}

// Anybody can send the public forms, and must not be able to flood the owner's Telegram.
const formLimit = rateLimit({
  name: 'form-alerts', windowMs: 60 * 60 * 1000, max: FORMS_AN_HOUR, key: (req) => req.businessId, message: 'Too many alerts',
});

async function alertForm(business, lines, button) {
  if (!business.owner_chat_id || await formLimit({ businessId: business.id, finished: [] })) return;
  await tellOwner(business, lines.filter(Boolean).join('\n'), [[button]]);
}

const amount = ({ price, currency }) => (price === null ? 'no price' : `${Number(price).toLocaleString('en-US')} ${currency}`);
const state = (p) => `${amount(p)}${p.is_available ? '' : ', sold out'}`;

/** What a post in the shop's channel has changed, see telegramChannels.js. */
export async function alertPost(business, channelTitle, { added, updated, unclear, unread = false }) {
  const changed = updated.filter((p) => state(p) !== state(p.before));
  if (!added.length && !changed.length && !unclear.length && !unread) return;
  const list = (title, lines) => (lines.length ? `\n\n${title}\n${lines.slice(0, 20).join('\n')}${lines.length > 20 ? `\nand ${lines.length - 20} more` : ''}` : '');
  await tellOwner(business, `📢 From your channel "${channelTitle}":${
    list('New products:', added.map((p) => `• ${cut(p.name, 80)}: ${state(p)}`))}${
    list('Changed:', changed.map((p) => `• ${cut(p.name, 80)}: ${state(p.before)} → ${state(p)}`))}${
    list('Not saved, because the price is not clear:', unclear.map((p) => `• ${cut(p.name, 80)} (${p.note})`))}${
    unread ? '\n\nI could not read a post, so nothing was changed. You can paste it under Products.' : ''}`,
  [[{ text: 'Open products', url: `${config.publicUrl}/products` }]]);
}

const notesLine = (notes) => notes && `Notes: ${cut(notes, 1000)}`;

export const alertBooking = (business, { customer_name, customer_phone, service, date, start_time, notes }) => alertForm(business, [
  `📅 ${customer_name} asks for an appointment:`, `${service}, ${date} at ${start_time.slice(0, 5)}`, `Phone: ${customer_phone}`, notesLine(notes),
  '\nThe customer is waiting for you to confirm it.',
], { text: 'Open appointments', url: `${config.publicUrl}/appointments` });

export const alertContact = (business, { name, phone, email, interest, notes }, conversationId) => alertForm(business, [
  `🔔 ${name} left contact details on your chat page:`, phone && `Phone: ${phone}`, email && `Email: ${email}`, interest && `Interest: ${interest}`, notesLine(notes),
], conversationId ? openButton({ id: conversationId }, 'Open the chat') : { text: 'Open leads', url: `${config.publicUrl}/leads` });
