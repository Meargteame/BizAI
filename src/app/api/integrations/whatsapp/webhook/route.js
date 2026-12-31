import db from '#server/db/connection.js';
import config from '#server/config.js';
import { empty, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { findBusinessByConnection, findOrCreateContact, findOrCreateConversation } from '#server/lib/channels.js';
import { later } from '#server/lib/later.js';
import { whatsappVisitor } from '#server/lib/visitor.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';
import { acceptMessage, answerSoon, lookForForgotten } from '#server/services/answerSoon.js';
import { clearDraft } from '#server/services/drafts.js';
import { chatIdOf, PAYMENT_PROBLEM, reportPaymentProblem } from '#server/services/whatsapp.js';

const ATTACHMENTS = { image: 'Photo', audio: 'Audio', video: 'Video', document: 'File', location: 'Location', contacts: 'Contact' };

/**
 * What someone sent, as text. The AI cannot see photos or hear voice messages,
 * but the owner should know that there was one. Null when there is nothing to
 * answer, such as a sticker or a reaction.
 */
const textOf = (message) => {
  const trimmed = (text) => (typeof text === 'string' ? text.trim() : '');
  if (message?.type === 'text') return trimmed(message.text?.body) || null;
  const kind = message?.type === 'audio' && message.audio?.voice ? 'Voice message' : ATTACHMENTS[message?.type];
  return kind ? `[${kind}] ${trimmed(message[message.type]?.caption)}`.trim() : null;
};

const isPhone = (id) => /^\d{5,20}$/.test(id);
const isUserId = (id) => /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9]{1,128}$/.test(id);

/**
 * Meta's own ID for the customer. It comes first because the phone number can
 * be missing in one message and there in the next, for people with a username.
 */
const senderOf = ({ from_user_id: userId, from }) => (isUserId(userId) ? userId : isPhone(from) ? from : null);

/** The phone number of a customer who first wrote without one. */
async function addPhone(businessId, customerId, phone) {
  await db('customers').where({ id: customerId, business_id: businessId }).whereNull('phone').update({ phone });
  await db('leads').where({ customer_id: customerId, business_id: businessId }).whereNull('phone').update({ phone });
}

/** Stores one message. */
async function storeMessage(businessId, value, message, sender, text) {
  const { from, id } = message;
  const phone = isPhone(from) ? from : null;
  const business = await db('businesses').where({ id: businessId }).first('ai_can_capture_leads');
  const profile = value.contacts?.find((c) => c && (c.user_id === sender || (phone && c.wa_id === phone)))?.profile?.name;
  const { customerId, leadId } = await findOrCreateContact({
    businessId,
    channel: 'whatsapp',
    externalId: sender,
    name: typeof profile === 'string' && profile.trim() ? profile.trim().slice(0, 255) : `WhatsApp ${sender.slice(-4)}`,
    phone,
    interest: text.substring(0, 160),
    captureLead: business.ai_can_capture_leads,
  });
  if (phone) await addPhone(businessId, customerId, phone);
  const conversationId = await findOrCreateConversation({
    businessId, channel: 'whatsapp', chatId: chatIdOf(value.metadata.phone_number_id, sender), customerId, leadId, title: text.substring(0, 80),
  });
  const known = { conversation_id: conversationId, external_id: id };
  await db('messages').where(known).del(); // from an attempt that was cut short
  const [stored] = await db('messages').insert({ ...known, role: 'user', content: text }).returning('id');
  await clearDraft(conversationId);
  await db('conversations').where({ id: conversationId }).update({ updated_at: new Date() });
  await db('analytics_events').insert({
    business_id: businessId, event_type: 'customer_inquiry', event_data: JSON.stringify({ channel: 'whatsapp', conversation_id: conversationId }),
  });
  return { conversationId, messageId: stored.id };
}

/** WhatsApp accepts a message first and may say later that it did not arrive. */
async function markUndelivered(businessId, statuses) {
  const failed = statuses.filter((s) => s?.status === 'failed' && typeof s.id === 'string');
  if (!failed.length) return;
  if (failed.some((s) => s.errors?.some?.((e) => e?.code === PAYMENT_PROBLEM))) reportPaymentProblem();
  await db('messages').whereIn('external_id', failed.map((s) => s.id)).whereNot({ role: 'user' })
    .whereIn('conversation_id', db('conversations').where({ business_id: businessId, channel: 'whatsapp' }).select('id'))
    .update({ delivery: 'failed' });
}

// Real incoming WhatsApp Cloud API Webhook
export const GET = route((req) => {
  // Webhook challenge verification for WhatsApp Meta developer platform
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (!config.whatsappVerifyToken) return empty(503);
  if (mode === 'subscribe' && webhookAuth.safeEqual(token, config.whatsappVerifyToken)) {
    return new Response(challenge ?? '', { headers: { 'Content-Type': 'text/plain' } });
  }
  return empty(403);
});

export const POST = route(async (req) => {
  if (!config.whatsappAppSecret) return empty(503);
  if (!webhookAuth.verifyWhatsAppSignature(req)) return empty(401);
  lookForForgotten();

  let claim = null;
  let busy = false;
  try {
    // One request can carry messages for several numbers.
    const changes = (Array.isArray(req.body?.entry) ? req.body.entry : []).flatMap((e) => e?.changes || []);
    for (const change of changes) {
      const value = change?.value;
      if (!Array.isArray(value?.messages) && !Array.isArray(value?.statuses)) continue;

      // Only the signed body says which number was messaged. The URL is not
      // signed, so nothing in it may choose the business.
      const businessId = await findBusinessByConnection('whatsapp', value.metadata?.phone_number_id);
      if (!businessId) {
        console.warn('WhatsApp message ignored: its number is not linked to a business');
        continue;
      }

      if (Array.isArray(value.statuses)) await markUndelivered(businessId, value.statuses);
      for (const message of value.messages || []) {
        const text = textOf(message);
        if (text === null || typeof message.id !== 'string') continue;
        const sender = senderOf(message);
        if (!sender) {
          reportProblem('WhatsApp webhook', 'a message without a usable sender ID was ignored');
          continue;
        }

        const event = { channel: 'whatsapp', scope: 'global', eventId: message.id, businessId };
        const state = await webhookAuth.claimEvent(event);
        if (state === 'busy') busy = true;
        if (state !== 'claimed') continue;
        claim = event;
        const { conversationId, messageId } = await storeMessage(businessId, value, message, sender, text);
        await acceptMessage(event, conversationId, messageId);
        claim = null;
        later(() => answerSoon(conversationId, messageId, { type: 'whatsapp', visitor: whatsappVisitor(sender, businessId), notices: true }));
      }
    }
    return empty(busy ? 503 : 200);
  } catch (err) {
    reportProblem('WhatsApp webhook', err);
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return empty(500); // Meta will retry
  }
});
