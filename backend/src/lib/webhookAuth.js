/**
 * Authentication and replay protection for inbound channel webhooks.
 * Every check fails closed: with no secret configured, the webhook is disabled.
 */
const crypto = require('crypto');
const config = require('../config');
const db = require('../db/connection');

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  // Hash first so the comparison is constant-time even for different lengths.
  const digest = (v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function telegramWebhooksEnabled() {
  return config.channelWebhookSecret.length >= 32;
}

/**
 * Per-business value to pass as `secret_token` in Telegram's setWebhook call.
 * Derived from one server secret, so a token for one business is useless for another.
 */
function telegramSecretFor(businessId) {
  return crypto
    .createHmac('sha256', config.channelWebhookSecret)
    .update(`telegram:${businessId}`)
    .digest('hex');
}

function verifyTelegram(req, businessId) {
  return safeEqual(req.get('X-Telegram-Bot-Api-Secret-Token'), telegramSecretFor(businessId));
}

/** Meta signs the exact request bytes with the app secret. */
function verifyWhatsAppSignature(req) {
  if (!config.whatsappAppSecret || !req.rawBody) return false;
  const expected = `sha256=${crypto
    .createHmac('sha256', config.whatsappAppSecret)
    .update(req.rawBody)
    .digest('hex')}`;
  return safeEqual(req.get('X-Hub-Signature-256'), expected);
}

/**
 * Record an event as handled. Returns false if it was already seen.
 * `scope` is the business ID for Telegram (update IDs are per bot) and
 * "global" for WhatsApp (message IDs are globally unique).
 */
async function claimEvent({ channel, scope, eventId, businessId }) {
  const rows = await db('webhook_events')
    .insert({ channel, scope, event_id: String(eventId), business_id: businessId })
    .onConflict(['channel', 'scope', 'event_id'])
    .ignore()
    .returning('id');
  return rows.length > 0;
}

/** Undo a claim when handling failed, so the platform's retry is accepted. */
async function releaseEvent({ channel, scope, eventId }) {
  await db('webhook_events').where({ channel, scope, event_id: String(eventId) }).del();
}

module.exports = {
  safeEqual, telegramWebhooksEnabled, telegramSecretFor, verifyTelegram,
  verifyWhatsAppSignature, claimEvent, releaseEvent,
};
