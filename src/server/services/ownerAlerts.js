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
const MESSAGES_AN_HOUR = 60; // of one customer, without the quiet time
const REPLY_DAYS = 30; // how long the owner can answer by replying to an alert
const MAX_FILE = 10 * 1024 * 1024; // passed on from one bot to another
const SEND_FILE = {
  photo: 'sendPhoto', voice: 'sendVoice', audio: 'sendAudio', video: 'sendVideo', video_note: 'sendVideoNote', document: 'sendDocument',
};
const CHANNEL_NAMES = { web_widget: 'chat page', telegram: 'Telegram bot', telegram_business: 'your Telegram', whatsapp: 'WhatsApp' };

export const cutText = (text, max) => (text.length > max ? `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : text);

const cut = cutText;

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

/** Lets the owner answer the customer by replying to this message in Telegram, see ownerReplies.js. */
export async function rememberAlert(businessId, botId, chatId, messageId, conversationId) {
  if (!botId || !Number.isSafeInteger(messageId)) return;
  await db('owner_alerts').where({ business_id: businessId }).where('created_at', '<', db.raw('now() - make_interval(days => ?)', [REPLY_DAYS])).del();
  await db('owner_alerts').insert({ bot_id: botId, chat_id: chatId, message_id: messageId, business_id: businessId, conversation_id: conversationId })
    .onConflict(['bot_id', 'chat_id', 'message_id']).merge();
}

/** A customer's file as Telegram's parameter: its ID, or the file itself when another bot has to send it. */
async function fileParam(business, botId, file) {
  if (file.bot_id === botId) return file.file_id;
  const bytes = await telegram.download(business.id, file.bot_id, file.file_id, MAX_FILE);
  return bytes && new File([bytes], file.name || { photo: 'photo.jpg', voice: 'voice.ogg', audio: 'audio.mp3', document: 'file' }[file.kind] || 'video.mp4', { type: file.mime || '' });
}

/**
 * Resolves to whether it was delivered. A problem at Telegram is no error: an
 * alert is only an extra. With `conversationId` the owner can reply to it.
 * `file` is what the customer sent, from messages.attachment.
 */
export async function tellOwner(business, text, buttons, { conversationId = null, file = null } = {}) {
  const chatId = business.owner_chat_id;
  if (!chatId) return false;
  const botId = business.owner_bot_id || (await telegram.getConnection(business.id))?.botId;
  const send = async (method, params) => {
    const sent = await telegram.callBot(business.id, botId, method, { chat_id: chatId, ...params }, 20000);
    if (sent.ok && conversationId) await rememberAlert(business.id, botId, chatId, sent.result?.message_id, conversationId);
    return sent;
  };
  const reply_markup = buttons.length ? { inline_keyboard: buttons } : undefined;
  const media = file && await fileParam(business, botId, file);
  const sendMedia = (more) => send(SEND_FILE[file.kind], { [file.kind]: media, ...more });

  let sent = null;
  const fits = file?.kind !== 'video_note' && telegram.canBeCaption(text);
  if (media && fits) sent = await sendMedia({ caption: text, reply_markup });
  // Without an answer from Telegram it may have arrived, and must not come twice.
  if (!sent || (!sent.ok && sent.code !== null)) {
    sent = await send('sendMessage', { text: telegram.fit(text), reply_markup });
    if (media && !fits && sent.ok) await sendMedia({});
  }
  // The owner blocked the bot, or the shop has another bot now.
  if (sent.code === 403) await db('businesses').where({ id: business.id, owner_chat_id: chatId }).update({ owner_chat_id: null, owner_bot_id: null });
  return sent.ok;
}

const openButton = (conv, text) => ({ text, url: `${config.publicUrl}/conversations?chat=${conv.id}` });

/** The AI answers this customer again, see telegramUpdates.js. */
export const resumeButton = (conversationId) => ({ text: '🤖 Let the AI answer', callback_data: `resume:${conversationId}` });

export async function customerName(conv) {
  const customer = conv.customer_id && await db('customers').where({ id: conv.customer_id, business_id: conv.business_id }).first('name');
  return customer?.name || 'A customer';
}

async function heading(conv) {
  return `${await customerName(conv)} (${CHANNEL_NAMES[conv.channel] || conv.channel})`;
}

export async function alertDraft(business, conversationId, { messageId, question, text, warnings, photo = null, file = null }) {
  if (!business.owner_chat_id) return;
  const conv = await db('conversations').where({ id: conversationId, business_id: business.id }).first();
  const check = warnings.length ? `\n\n⚠️ Check first: ${warnings.join(', ')} is not in your price list.` : '';
  await tellOwner(business, `${await heading(conv)}:\n${cut(question, 800)}\n\nDraft answer:\n${cut(text, 2500)}${photo ? `\n\n🖼 With this picture: ${photo}` : ''}${check}\n\nOr reply to this message with your own answer.`, [
    [{ text: '✅ Send', callback_data: `send:${messageId}` }, { text: 'Skip', callback_data: `skip:${messageId}` }],
    [openButton(conv, '✏️ Edit in Sellumi.ai')],
  ], { conversationId, file: conv.channel === 'telegram_business' ? null : file }); // in their own account, the owner has it already
}

// Anybody can write to a shop, and must not be able to flood the owner's Telegram.
const messageLimit = rateLimit({
  name: 'message-alerts', windowMs: 60 * 60 * 1000, max: MESSAGES_AN_HOUR, key: (req) => req.conversationId, message: 'Too many alerts',
});

const ordersLimit = rateLimit({
  name: 'order-alerts', windowMs: 60 * 60 * 1000, max: 30, key: (req) => req.source, message: 'Too many alerts',
});
/** Whether there were too many orders lately. Anybody can order on the chat page, so there all count together. */
export const orderAlertLimit = (businessId, { channel, conversation_id: chat }) => ordersLimit({ source: channel === 'web_widget' ? businessId : String(chat), finished: [] });

/** A message in a chat that the owner is answering, while the AI is quiet. */
export async function alertMessage(business, conversationId, { question, file = null }) {
  if (!business.owner_chat_id || await messageLimit({ conversationId, finished: [] })) return;
  const conv = await db('conversations').where({ id: conversationId, business_id: business.id }).first();
  if (!conv) return;
  await tellOwner(business, `💬 ${await heading(conv)}:\n${cut(question, 1500)}\n\nReply to this message to answer. The AI is quiet in this chat.`, [
    [resumeButton(conv.id), openButton(conv, 'Open the chat')],
  ], { conversationId, file });
}

/**
 * `reason` completes the sentence "The AI ...". With `always` it also comes
 * within the quiet time: the customer has sent something new that matters.
 */
export async function alertWaiting(business, conversationId, { question, reason, file = null, always = false }) {
  if (!business.owner_chat_id || (always && await messageLimit({ conversationId, finished: [] }))) return;
  // One statement, so that messages arriving together cause one alert.
  const [conv] = await db('conversations').where({ id: conversationId, business_id: business.id })
    .where((q) => (always ? q : q.whereNull('owner_alerted_at').orWhere('owner_alerted_at', '<', db.raw('now() - make_interval(mins => ?)', [QUIET_MINUTES]))))
    .update({ owner_alerted_at: db.fn.now() }).returning('*');
  if (!conv) return;
  await tellOwner(business, `🔔 ${await heading(conv)} needs you:\n${cut(question, 1500)}\n\nThe AI ${reason}.\n\nReply to this message to answer.`, [[openButton(conv, 'Open the chat')]], { conversationId, file });
}

// Anybody can send the public forms, and must not be able to flood the owner's Telegram.
const formLimit = rateLimit({
  name: 'form-alerts', windowMs: 60 * 60 * 1000, max: FORMS_AN_HOUR, key: (req) => req.businessId, message: 'Too many alerts',
});

async function alertForm(business, lines, button, conversationId = null) {
  if (!business.owner_chat_id || await formLimit({ businessId: business.id, finished: [] })) return;
  await tellOwner(business, lines.filter(Boolean).join('\n'), [[button]], { conversationId });
}

const amount = ({ price, currency }) => (price === null ? 'no price' : `${Number(price).toLocaleString('en-US')} ${currency}`);
const state = (p) => `${amount(p)}${p.is_available ? '' : ', sold out'}`;

/** What a post in the shop's channel has changed, see telegramChannels.js. */
export async function alertPost(business, channelTitle, { added, updated, unclear, unread = false }) {
  const changed = updated.filter((p) => state(p) !== state(p.before));
  const details = updated.filter((p) => p.description !== p.before.description);
  const kept = updated.filter((p) => p.keptDescription);
  if (!added.length && !changed.length && !details.length && !kept.length && !unclear.length && !unread) return;
  const list = (title, lines) => (lines.length ? `\n\n${title}\n${lines.slice(0, 20).join('\n')}${lines.length > 20 ? `\nand ${lines.length - 20} more` : ''}` : '');
  await tellOwner(business, `📢 From your channel "${channelTitle}":${
    list('New products:', added.map((p) => `• ${cut(p.name, 80)}: ${state(p)}`))}${
    list('Changed:', changed.map((p) => `• ${cut(p.name, 80)}: ${state(p.before)} → ${state(p)}`))}${
    list('New details:', details.map((p) => `• ${cut(p.name, 80)}: ${cut(p.description, 200)}`))}${
    list('Your post says something new, but I kept the description that you wrote yourself. Please check it:', kept.map((p) => `• ${cut(p.name, 80)}: ${cut(p.keptDescription, 200)}`))}${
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
], conversationId ? openButton({ id: conversationId }, 'Open the chat') : { text: 'Open leads', url: `${config.publicUrl}/leads` }, conversationId);
