/** Messages from the shop's bot to its owner: a draft to approve, or a customer who needs them. */
import crypto from 'node:crypto';
import config from '../config.js';
import db from '../db/connection.js';
import { safeEqual } from '../lib/webhookAuth.js';
import * as telegram from './telegram.js';

const LINK_MINUTES = 15;
const QUIET_MINUTES = 10; // for one conversation, except for drafts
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
  await db('businesses').where({ id: businessId }).update({ owner_chat_id: String(message.chat.id) });
  return true;
}

/** Resolves to whether it was delivered. Never throws: an alert is only an extra. */
async function tellOwner(business, text, buttons) {
  if (!business.owner_chat_id) return false;
  const { ok, code } = await telegram.callBot(business.id, 'sendMessage', {
    chat_id: business.owner_chat_id, text: telegram.fit(text), reply_markup: { inline_keyboard: buttons },
  });
  // The owner blocked the bot, or the shop has another bot now.
  if (code === 403) await db('businesses').where({ id: business.id, owner_chat_id: business.owner_chat_id }).update({ owner_chat_id: null });
  return ok;
}

const openButton = (conv, text) => ({ text, url: `${config.publicUrl}/conversations?chat=${conv.id}` });

async function heading(conv) {
  const customer = conv.customer_id && await db('customers').where({ id: conv.customer_id, business_id: conv.business_id }).first('name');
  return `${customer?.name || 'A customer'} (${CHANNEL_NAMES[conv.channel] || conv.channel})`;
}

export async function alertDraft(business, conversationId, { messageId, question, text, warnings }) {
  if (!business.owner_chat_id) return;
  const conv = await db('conversations').where({ id: conversationId, business_id: business.id }).first();
  const check = warnings.length ? `\n\n⚠️ Check first: ${warnings.join(', ')} is not in your price list.` : '';
  await tellOwner(business, `${await heading(conv)}:\n${cut(question, 800)}\n\nDraft answer:\n${cut(text, 2500)}${check}`, [
    [{ text: '✅ Send', callback_data: `send:${messageId}` }, { text: 'Skip', callback_data: `skip:${messageId}` }],
    [openButton(conv, '✏️ Edit in BizAI')],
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
  await tellOwner(business, `🔔 ${await heading(conv)} needs you:\n${cut(question, 1500)}\n\nThe AI ${reason}.`, [[openButton(conv, 'Answer in BizAI')]]);
}
