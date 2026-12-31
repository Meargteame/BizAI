/**
 * Authentication and replay protection for inbound channel webhooks.
 * Every check fails closed: with no secret configured, the webhook is disabled.
 */
import crypto from 'node:crypto';
import config from '../config.js';
import db from '../db/connection.js';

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
 * A bot connected by its owner has a secret of its own, tied to its bot ID.
 */
function telegramSecretFor(businessId, botId = null) {
  return crypto
    .createHmac('sha256', config.channelWebhookSecret)
    .update(botId ? `telegram:${businessId}:${botId}` : `telegram:${businessId}`)
    .digest('hex');
}

function verifyTelegram(req, businessId, botId = null) {
  return safeEqual(req.headers.get('X-Telegram-Bot-Api-Secret-Token'), telegramSecretFor(businessId, botId));
}

/** Meta signs the exact request bytes with the app secret. */
function verifyWhatsAppSignature(req) {
  if (!config.whatsappAppSecret || !req.rawBody) return false;
  const expected = `sha256=${crypto
    .createHmac('sha256', config.whatsappAppSecret)
    .update(req.rawBody)
    .digest('hex')}`;
  return safeEqual(req.headers.get('X-Hub-Signature-256'), expected);
}

/** After this long, an unfinished event was abandoned: its server has died. */
const ABANDONED_AFTER_SECONDS = 120 + (2 * config.llmTimeoutMs) / 1000; // see ANSWER_TIMEOUT_MS

/**
 * Start handling an event. Returns:
 *   "claimed"  it is ours; call completeEvent or releaseEvent afterwards
 *   "done"     it was already handled
 *   "busy"     another request is handling it; ask the platform to retry
 * `scope` is the business ID for a shop's own Telegram bot, "bot:ID" for the
 * platform's (update IDs are per bot) and
 * "global" for WhatsApp (message IDs are globally unique).
 */
async function claimEvent({ channel, scope, eventId, businessId }) {
  const { rows } = await db.raw(
    `insert into webhook_events (channel, scope, event_id, business_id) values (?, ?, ?, ?)
     on conflict (channel, scope, event_id) do update set created_at = now()
       where webhook_events.completed_at is null
         and webhook_events.created_at < now() - make_interval(secs => ?)
     returning id`,
    [channel, scope, String(eventId), businessId, ABANDONED_AFTER_SECONDS]
  );
  if (rows.length) return 'claimed';
  const existing = await db('webhook_events').where({ channel, scope, event_id: String(eventId) }).first('completed_at');
  return existing?.completed_at ? 'done' : 'busy';
}

async function completeEvent({ channel, scope, eventId }, trx = db) {
  await trx('webhook_events').where({ channel, scope, event_id: String(eventId) }).update({ completed_at: db.fn.now() });
}

/** Undo a claim when handling failed, so the platform's retry is accepted. */
async function releaseEvent({ channel, scope, eventId }) {
  await db('webhook_events').where({ channel, scope, event_id: String(eventId) }).del();
}

export {
  safeEqual, telegramWebhooksEnabled, telegramSecretFor, verifyTelegram,
  verifyWhatsAppSignature, claimEvent, completeEvent, releaseEvent,
};
