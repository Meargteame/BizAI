import db from '#server/db/connection.js';
import config from '#server/config.js';
import { empty, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { findOrCreateContact, findBusinessByConnection } from '#server/lib/channels.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';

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
      if (!Array.isArray(value?.messages)) continue; // delivery receipts and similar

      // Only the signed body says which number was messaged. The URL is not
      // signed, so nothing in it may choose the business.
      const businessId = await findBusinessByConnection('whatsapp', value.metadata?.phone_number_id);
      if (!businessId) {
        console.warn('WhatsApp message ignored: its number is not linked to a business');
        continue;
      }

      for (const message of value.messages) {
        if (message?.type !== 'text' || !message.id || typeof message.from !== 'string') continue;

        const event = { channel: 'whatsapp', scope: 'global', eventId: message.id, businessId };
        const state = await webhookAuth.claimEvent(event);
        if (state === 'busy') busy = true;
        if (state !== 'claimed') continue;
        claim = event;
        const business = await db('businesses').where({ id: businessId }).first('ai_can_capture_leads');
        await findOrCreateContact({
          businessId,
          channel: 'whatsapp',
          externalId: message.from,
          name: `WhatsApp ${message.from.slice(-4)}`,
          phone: message.from,
          interest: message.text?.body?.substring(0, 160) || 'WhatsApp message',
          captureLead: business.ai_can_capture_leads,
        });
        await webhookAuth.completeEvent(event);
        claim = null;
      }
    }
    return empty(busy ? 503 : 200);
  } catch (err) {
    reportProblem('WhatsApp webhook', err);
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return empty(500); // Meta will retry
  }
});
