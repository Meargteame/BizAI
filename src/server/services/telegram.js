/** Telegram Bot API calls and the bot each business has connected. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { encrypt, decrypt } from '../lib/secrets.js';
import { telegramSecretFor, telegramWebhooksEnabled } from '../lib/webhookAuth.js';

const MAX_LENGTH = 4096;
/** The last four are about sellers' own accounts, see telegramUpdates.js. */
const UPDATES = ['message', 'callback_query', 'business_connection', 'business_message', 'edited_business_message', 'deleted_business_messages'];
const TOKEN_FORMAT = /^\d{5,20}:[A-Za-z0-9_-]{30,100}$/;

/** Telegram refuses longer messages, and the customer would get nothing. */
function fit(text) {
  if (text.length <= MAX_LENGTH) return text;
  return `${text.slice(0, MAX_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

/**
 * Resolves to { ok, result, code }. `code` is Telegram's error code, or null
 * when there was no answer, in which case the call may still have worked.
 * The token is part of the URL, so neither may ever be logged.
 */
async function call(token, method, params = {}) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(10000),
    });
    const body = await response.json();
    if (body.ok) return { ok: true, result: body.result, code: 200 };
    console.error(`Telegram ${method} refused: ${body.error_code}`);
    return { ok: false, code: body.error_code || response.status };
  } catch (err) {
    console.error(`Telegram ${method} got no answer: ${err.name}`);
    return { ok: false, code: null };
  }
}

const isTokenError = (code) => code === 401 || code === 404;

/** Can bots be connected on this server at all? */
const canConnect = () => telegramWebhooksEnabled() && !!config.publicUrl;

async function getConnection(businessId) {
  const row = await db('channel_connections').where({ business_id: businessId, channel: 'telegram' }).first();
  if (!row) return null;
  return { botId: row.external_id, username: row.display_name, token: row.credentials && decrypt(row.credentials, businessId) };
}

// Connecting holds a database connection while Telegram answers, so only a few
// may run at once. Otherwise they could take every connection the app has.
const MAX_CONNECTING = 2;
const connecting = globalThis.__bizaiConnecting ??= new Set(); // shared by every copy of this file

async function connect(businessId, token) {
  if (connecting.has(businessId) || connecting.size >= MAX_CONNECTING) {
    throw new UserError(429, 'Another bot is being connected right now. Please try again in a moment.');
  }
  connecting.add(businessId);
  try {
    return await connectBot(businessId, token);
  } finally {
    connecting.delete(businessId);
  }
}

async function connectBot(businessId, token) {
  if (!canConnect()) {
    throw new UserError(503, 'Telegram is not set up on this server. The administrator needs to set CHANNEL_WEBHOOK_SECRET and PUBLIC_URL.');
  }
  if (typeof token !== 'string' || !TOKEN_FORMAT.test(token.trim())) {
    throw new UserError(422, 'That does not look like a bot token. Copy the whole token from @BotFather.');
  }
  const bot = token.trim();
  const me = await call(bot, 'getMe');
  if (isTokenError(me.code)) throw new UserError(422, 'Telegram does not recognise this token. Copy it again from @BotFather.');
  if (!me.ok) throw new UserError(502, 'Telegram did not answer. Please try again.');

  const previous = await getConnection(businessId);
  const botId = String(me.result.id);
  try {
    await db.transaction(async (trx) => {
      // The link is written first: its unique index stops two businesses from
      // taking the same bot. It is only kept if Telegram accepts the webhook.
      await trx('channel_connections').where({ business_id: businessId, channel: 'telegram' }).del();
      await trx('channel_connections').insert({
        business_id: businessId, channel: 'telegram', external_id: botId,
        display_name: me.result.username, credentials: encrypt(bot, businessId),
      });
      const hook = await call(bot, 'setWebhook', {
        url: `${config.publicUrl}/api/integrations/telegram/webhook?business_id=${businessId}&bot_id=${botId}`,
        secret_token: telegramSecretFor(businessId, botId),
        allowed_updates: UPDATES,
      });
      if (!hook.ok) throw new UserError(502, 'Telegram did not accept the connection. Please try again.');
    });
  } catch (err) {
    if (err.code === '23505') {
      throw new UserError(409, 'This bot is already connected to a business. Disconnect it there first.');
    }
    throw err;
  }
  if (previous && previous.botId !== botId) {
    await forgetBot(businessId, previous.botId);
    // If this fails, the old bot's messages are still refused: it is not the
    // connected bot any more.
    if (previous.token) await call(previous.token, 'deleteWebhook');
  }
  return { username: me.result.username };
}

/** Accounts and alerts belong to one bot; another one cannot write to them. */
async function forgetBot(businessId, botId) {
  await db('telegram_accounts').where({ business_id: businessId, bot_id: botId }).del();
  await db('businesses').where({ id: businessId }).update({ owner_chat_id: null });
}

async function disconnect(businessId) {
  const connection = await getConnection(businessId);
  if (!connection) return;
  if (connection.token) {
    const { ok, code } = await call(connection.token, 'deleteWebhook');
    // If Telegram kept the webhook, the bot would go on answering customers.
    if (!ok && !isTokenError(code)) throw new UserError(502, 'Telegram did not answer, so the bot is still connected. Please try again.');
  }
  await db('channel_connections').where({ business_id: businessId, channel: 'telegram', external_id: connection.botId }).del();
  await forgetBot(businessId, connection.botId);
}

/** Any Bot API method, with the shop's own bot. Resolves like call(). */
async function callBot(businessId, method, params) {
  const connection = await getConnection(businessId);
  return connection?.token ? call(connection.token, method, params) : { ok: false, code: null };
}

/**
 * Resolves to true when Telegram confirmed the message and false when it did
 * not answer, so the message may have arrived. Throws a UserError when it was
 * certainly not sent. With `connectionId` it is written in the name of the
 * person whose account that is, see telegramAccounts.js.
 */
async function sendMessage(businessId, chatId, text, connectionId = undefined) {
  const connection = await getConnection(businessId);
  if (!connection?.token) throw new UserError(409, 'Connect your Telegram bot under Integrations to reply here.');
  const { ok, code } = await call(connection.token, 'sendMessage', { chat_id: chatId, text, business_connection_id: connectionId });
  if (ok) return true;
  if (code === null) return false;
  if (code === 400 && connectionId) throw new UserError(409, 'Not sent: Telegram lets bots answer here only within 24 hours of the customer\'s last message. Write to them in your Telegram app.');
  if (code === 401 || code === 404) throw new UserError(409, 'Telegram no longer accepts your bot token. Connect the bot again under Integrations.');
  if (code === 403) throw new UserError(409, 'Not sent: this customer has blocked the bot or never opened it.');
  if (code === 429) throw new UserError(429, 'Not sent: Telegram asks you to slow down. Try again in a minute.');
  throw new UserError(502, 'Not sent: Telegram refused the message.');
}

async function isConnectedBot(businessId, botId) {
  return !!(await db('channel_connections').where({ business_id: businessId, channel: 'telegram', external_id: botId }).first('id'));
}

export { callBot, fit, canConnect, getConnection, isConnectedBot, connect, disconnect, sendMessage };
