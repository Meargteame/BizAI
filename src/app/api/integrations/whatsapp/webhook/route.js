import db from '#server/db/connection.js';
import config from '#server/config.js';
import { empty, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { findBusinessByConnection, findOrCreateContact, findOrCreateConversation } from '#server/lib/channels.js';
import { later } from '#server/lib/later.js';
import { whatsappVisitor } from '#server/lib/visitor.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';
import { answerSoon } from '#server/services/answerSoon.js';
import { clearDraft } from '#server/services/drafts.js';
import { chatIdOf } from '#server/services/whatsapp.js';

/** What someone wrote, also under a photo. Null for everything without words. */
const textOf = (message) => {
  const text = message?.type === 'text' ? message.text?.body : message?.[message?.type]?.caption;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
};

/** Stores one message and has it answered in a moment. */
async function storeMessage(businessId, value, message, text) {
  const { from, id } = message;
  const business = await db('businesses').where({ id: businessId }).first('ai_can_capture_leads');
  const profile = value.contacts?.find((c) => c?.wa_id === from)?.profile?.name;
  const { customerId, leadId } = await findOrCreateContact({
    businessId,
    channel: 'whatsapp',
    externalId: from,
    name: typeof profile === 'string' && profile.trim() ? profile.trim().slice(0, 255) : `WhatsApp ${from.slice(-4)}`,
    phone: from,
    interest: text.substring(0, 160),
    captureLead: business.ai_can_capture_leads,
  });
  const conversationId = await findOrCreateConversation({
    businessId, channel: 'whatsapp', chatId: chatIdOf(value.metadata.phone_number_id, from), customerId, leadId, title: text.substring(0, 80),
  });
  const known = { conversation_id: conversationId, external_id: id };
  await db('messages').where(known).del(); // from an attempt that was cut short
  const [stored] = await db('messages').insert({ ...known, role: 'user', content: text }).returning('id');
  await clearDraft(conversationId);
  await db('conversations').where({ id: conversationId }).update({ updated_at: new Date() });
  await db('analytics_events').insert({
    business_id: businessId, event_type: 'customer_inquiry', event_data: JSON.stringify({ channel: 'whatsapp', conversation_id: conversationId }),
  });
  return () => later(() => answerSoon(conversationId, stored.id, { type: 'whatsapp', visitor: whatsappVisitor(from, businessId), notices: true }));
}

/** WhatsApp accepts a message first and may say later that it did not arrive. */
async function markUndelivered(businessId, statuses) {
  const ids = statuses.filter((s) => s?.status === 'failed' && typeof s.id === 'string').map((s) => s.id);
  if (!ids.length) return;
  await db('messages').whereIn('external_id', ids).whereNot({ role: 'user' })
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
        if (text === null || typeof message.id !== 'string' || !/^\d{5,20}$/.test(message.from)) continue;

        const event = { channel: 'whatsapp', scope: 'global', eventId: message.id, businessId };
        const state = await webhookAuth.claimEvent(event);
        if (state === 'busy') busy = true;
        if (state !== 'claimed') continue;
        claim = event;
        const answer = await storeMessage(businessId, value, message, text);
        await webhookAuth.completeEvent(event);
        claim = null;
        answer();
      }
    }
    return empty(busy ? 503 : 200);
  } catch (err) {
    reportProblem('WhatsApp webhook', err);
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return empty(500); // Meta will retry
  }
});
