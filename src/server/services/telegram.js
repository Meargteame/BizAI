/** Telegram Bot API calls, with the platform's bot or the one a business has connected. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { reportProblem } from '../lib/alerts.js';
import { encrypt, decrypt } from '../lib/secrets.js';
import { telegramSecretFor, telegramWebhooksEnabled } from '../lib/webhookAuth.js';

const MAX_LENGTH = 4096;
const MAX_CAPTION = 1024;
const MAX_DOWNLOAD = 1024 * 1024;
const UPDATES = [
  'message', 'callback_query',
  'inline_query', // see telegramInline.js
  'business_connection', 'business_message', 'edited_business_message', 'deleted_business_messages', // sellers' own accounts, see telegramUpdates.js
  'my_chat_member', 'channel_post', 'edited_channel_post', // see telegramChannels.js
];
const PLATFORM_UPDATES = [...UPDATES, 'managed_bot'];
/** Every shop shares this bot, see platformBot.js. Null when there is none. */
const PLATFORM_BOT_ID = config.telegramBotToken.split(':')[0] || null;
const TOKEN_FORMAT = /^\d{5,20}:[A-Za-z0-9_-]{30,100}$/;

/** Telegram refuses longer messages, and the customer would get nothing. */
function fit(text) {
  if (text.length <= MAX_LENGTH) return text;
  return `${text.slice(0, MAX_LENGTH - 1).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

/** Telegram takes files only in a form, where everything that is not text is JSON. */
function formOf(params) {
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    form.append(key, value instanceof Blob || typeof value === 'string' ? value : JSON.stringify(value));
  }
  return form;
}

/**
 * Resolves to { ok, result, code }. `code` is Telegram's error code, or null
 * when there was no answer, in which case the call may still have worked.
 * The token is part of the URL, so neither may ever be logged.
 */
async function call(token, method, params = {}, timeoutMs = 10000) {
  const hasFile = Object.values(params).some((value) => value instanceof Blob);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      ...(hasFile ? { body: formOf(params) } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params) }),
      signal: AbortSignal.timeout(timeoutMs),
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

/** No answer, too many calls, or trouble at Telegram: the same call may work in a moment. */
const mayWorkLater = (code) => code === null || code === 429 || code >= 500;

const isTokenError = (code) => code === 401 || code === 404;

/** Can bots be connected on this server at all? */
const canConnect = () => telegramWebhooksEnabled() && !!config.publicUrl;

async function getConnection(businessId) {
  const row = await db('channel_connections').where({ business_id: businessId, channel: 'telegram' }).first();
  if (!row) return null;
  return { botId: row.external_id, username: row.display_name, token: row.credentials && decrypt(row.credentials, businessId) };
}

/** The token to use for one of a shop's bots: its own one, unless `botId` is the platform's. */
async function tokenFor(businessId, botId = null) {
  if (botId && botId === PLATFORM_BOT_ID) return config.telegramBotToken;
  const connection = await getConnection(businessId);
  return connection && (!botId || connection.botId === botId) ? connection.token : null;
}

const RECHECK_MS = 60 * 1000;
const platform = globalThis.__bizaiPlatformBot ??= { username: null, canMakeBots: false, checkedAt: 0 };

/**
 * The platform's bot, or null when there is none or Telegram does not answer.
 * `canMakeBots`: Bot Management Mode is on, so it can make bots for shops.
 */
async function getPlatformBot() {
  if (!PLATFORM_BOT_ID || !canConnect()) return null;
  if (!platform.username || (!platform.canMakeBots && Date.now() - platform.checkedAt > RECHECK_MS)) {
    const { ok, result } = await call(config.telegramBotToken, 'getMe');
    if (ok) Object.assign(platform, { username: result.username, canMakeBots: !!result.can_manage_bots, checkedAt: Date.now() });
  }
  return platform.username ? { botId: PLATFORM_BOT_ID, username: platform.username, canMakeBots: platform.canMakeBots } : null;
}

const hasPlatformBot = () => !!PLATFORM_BOT_ID && canConnect();

const platformWebhookUrl = () => `${config.publicUrl}/api/integrations/telegram/platform-webhook`;

const INLINE = { supports_inline_queries: true, inline_query_placeholder: 'Find a product to share' };

async function registerPlatformBot() {
  if (!canConnect()) return { ok: false, code: 'settings' };
  // The same switches as in @BotFather. If this fails, connectBot.js says which one is off.
  await call(config.telegramBotToken, 'setMySettings', { ...INLINE, can_connect_to_business: true, can_manage_bots: true });
  const me = await call(config.telegramBotToken, 'getMe');
  if (!me.ok) return me;
  const { ok, code } = await call(config.telegramBotToken, 'setWebhook', {
    url: platformWebhookUrl(), secret_token: telegramSecretFor('platform', PLATFORM_BOT_ID), allowed_updates: PLATFORM_UPDATES,
  });
  return { ok, code, username: me.result.username, secretary: !!me.result.can_connect_to_business, canMakeBots: !!me.result.can_manage_bots };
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

/** The page that opens inside Telegram. A username the shop had before still works. */
const shopUrl = (slug) => `${config.publicUrl}/shop/${slug}`;

/** Where a shop's bot sends its messages. */
async function setUpBot(businessId, botId, token) {
  const hook = await call(token, 'setWebhook', {
    url: `${config.publicUrl}/api/integrations/telegram/webhook?business_id=${businessId}&bot_id=${botId}`,
    secret_token: telegramSecretFor(businessId, botId),
    allowed_updates: UPDATES,
  });
  return hook.ok;
}

/** The button that opens the shop next to the text box. */
async function setMenu(businessId, token) {
  if (!config.publicUrl.startsWith('https://')) return; // Telegram opens nothing else
  const { slug } = await db('businesses').where({ id: businessId }).first('slug');
  await call(token, 'setChatMenuButton', { menu_button: { type: 'web_app', text: 'Shop', web_app: { url: shopUrl(slug) } } });
}

/** Tells Telegram again what the shops' bots need. A new version can need more than they were connected with. */
async function refreshShopBots() {
  const rows = await db('channel_connections').where({ channel: 'telegram' }).whereNot({ external_id: PLATFORM_BOT_ID || '' }).select('business_id', 'external_id', 'credentials');
  let failed = 0;
  for (const { business_id: businessId, external_id: botId, credentials } of rows) {
    const token = credentials && decrypt(credentials, businessId);
    if (token && await setUpBot(businessId, botId, token)) await setMenu(businessId, token);
    else failed++;
  }
  return { count: rows.length, failed };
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
  // It would then send every shop's messages to this one.
  if (botId === PLATFORM_BOT_ID) throw new UserError(422, 'This is the bot that all shops share. Make your own bot in @BotFather, or connect your Telegram account instead.');
  try {
    await db.transaction(async (trx) => {
      // The link is written first: its unique index stops two businesses from
      // taking the same bot. It is only kept if Telegram accepts the webhook.
      await trx('channel_connections').where({ business_id: businessId, channel: 'telegram' }).del();
      await trx('channel_connections').insert({
        business_id: businessId, channel: 'telegram', external_id: botId,
        display_name: me.result.username, credentials: encrypt(bot, businessId),
      });
      if (!(await setUpBot(businessId, botId, bot))) throw new UserError(502, 'Telegram did not accept the connection. Please try again.');
    });
  } catch (err) {
    if (err.code === '23505') {
      throw new UserError(409, 'This bot is already connected to a business. Disconnect it there first.');
    }
    throw err;
  }
  await setMenu(businessId, bot);
  await call(bot, 'setMySettings', INLINE); // only once: the seller may change it in @BotFather
  if (previous && previous.botId !== botId && previous.botId !== PLATFORM_BOT_ID) {
    await forgetBot(businessId, previous.botId);
    // If this fails, the old bot's messages are still refused: it is not the
    // connected bot any more.
    if (previous.token) await release(previous.token);
  }
  return { username: me.result.username };
}

/** Telegram stops sending us this bot's messages. */
async function release(token) {
  const [result] = await Promise.all([
    call(token, 'deleteWebhook'),
    call(token, 'setChatMenuButton', { menu_button: { type: 'default' } }),
    call(token, 'setMySettings', { supports_inline_queries: false, inline_query_placeholder: '' }),
  ]);
  return result;
}

/** Accounts, channels and alerts belong to one bot; another one cannot write to them. */
async function forgetBot(businessId, botId) {
  await db('telegram_channels').where({ business_id: businessId, bot_id: botId }).del();
  await db('telegram_accounts').where({ business_id: businessId, bot_id: botId }).del();
  await db('businesses').where({ id: businessId }).where((q) => q.whereNull('owner_bot_id').orWhere({ owner_bot_id: botId }))
    .update({ owner_chat_id: null, owner_bot_id: null });
}

/** Stops using a bot whose token does not work any more. */
async function dropBot(businessId, botId) {
  await db('channel_connections').where({ business_id: businessId, channel: 'telegram', external_id: botId }).del();
  await forgetBot(businessId, botId);
}

async function disconnect(businessId) {
  const connection = await getConnection(businessId);
  if (!connection) return;
  // Someone may have connected the platform's bot here before it was one. All shops need it.
  const isShared = connection.botId === PLATFORM_BOT_ID;
  if (connection.token && !isShared) {
    const { ok, code } = await release(connection.token);
    // If Telegram kept the webhook, the bot would go on answering customers.
    if (!ok && !isTokenError(code)) throw new UserError(502, 'Telegram did not answer, so the bot is still connected. Please try again.');
  }
  if (isShared) await db('channel_connections').where({ business_id: businessId, channel: 'telegram', external_id: connection.botId }).del();
  else await dropBot(businessId, connection.botId);
}

/** Any Bot API method, with the bot that tokenFor() finds. Resolves like call(). */
async function callBot(businessId, botId, method, params, timeoutMs) {
  const token = await tokenFor(businessId, botId);
  return token ? call(token, method, params, timeoutMs) : { ok: false, code: null };
}

/** Shows a private chat an answer that is still being written; an empty text shows "Thinking…". */
async function draftSender(businessId, botId, chatId, draftId) {
  const token = await tokenFor(businessId, botId);
  return async (text) => {
    if (!token) return false;
    if (text) return (await call(token, 'sendMessageDraft', { chat_id: chatId, draft_id: draftId, text: fit(text) }, 3000)).ok;
    // Not an empty draft: Telegram Desktop leaves its "..." below the answer
    await call(token, 'sendChatAction', { chat_id: chatId, action: 'typing' }, 3000);
    return true;
  };
}

/** A file that someone sent, or null when it cannot be loaded. The address has the token in it, so it may never be logged. */
async function download(businessId, botId, fileId, maxBytes = MAX_DOWNLOAD) {
  const token = await tokenFor(businessId, botId);
  const { result } = token ? await call(token, 'getFile', { file_id: fileId }) : {};
  if (!result?.file_path || result.file_size > maxBytes) return null;
  try {
    const response = await fetch(`https://api.telegram.org/file/bot${token}/${result.file_path}`, { signal: AbortSignal.timeout(15000) });
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  } catch (err) {
    console.error(`Telegram file got no answer: ${err.name}`);
    return null;
  }
}

const canBeCaption = (text) => text.length <= MAX_CAPTION;

const ALBUM_TIMEOUT_MS = 20000; // Telegram loads every picture before it answers

/**
 * Sends pictures: one with `text` and buttons under it, or several together.
 * Under several, Telegram allows no buttons, so their text has to follow. Null
 * when nothing was sent, otherwise { confirmed, textSent }. `confirmed` is
 * false when Telegram did not answer, so they may have arrived.
 */
async function sendPictures(token, { reply_markup, ...chat }, photos, text = '') {
  if (photos.length > 1) {
    const { ok, code } = await call(token, 'sendMediaGroup', { ...chat, media: photos.map((media) => ({ type: 'photo', media })) }, ALBUM_TIMEOUT_MS);
    if (ok || code === null) return { confirmed: ok, textSent: false };
  }
  // Telegram refuses all of them when it cannot load one. Then the first is better than none.
  if (photos.length && canBeCaption(text)) {
    const { ok, code } = await call(token, 'sendPhoto', { ...chat, reply_markup, photo: photos[0], caption: text });
    if (ok || code === null) return { confirmed: ok, textSent: true };
  }
  return null;
}

/**
 * Resolves to { confirmed, withPhoto }. `confirmed` is false when Telegram did
 * not answer, so the message may have arrived. Throws a UserError when it was
 * certainly not sent. With `account` it is written in the name of the person
 * whose account that is, see telegramAccounts.js. `photos` and `reply_markup`
 * come from telegramShop.js; photos that Telegram refuses are left out.
 */
async function sendMessage(businessId, chatId, text, { account = null, photos = [], reply_markup } = {}) {
  const connectionId = account?.connection_id;
  const token = await tokenFor(businessId, account?.bot_id);
  if (!token) throw new UserError(409, 'Connect your Telegram bot under Integrations to reply here.');
  const common = { chat_id: chatId, business_connection_id: connectionId, reply_markup };
  const pictures = await sendPictures(token, common, photos, text);
  if (pictures?.textSent) return { confirmed: pictures.confirmed, withPhoto: true };
  const { ok, code } = await call(token, 'sendMessage', { ...common, text });
  if (ok || code === null) return { confirmed: ok && pictures?.confirmed !== false, withPhoto: !!pictures };
  return refuse(code, account);
}

/** A photo of the owner, with a text that may be empty. Resolves and throws like sendMessage(). */
async function sendPhoto(businessId, chatId, bytes, text, { account = null } = {}) {
  const token = await tokenFor(businessId, account?.bot_id);
  if (!token) throw new UserError(409, 'Connect your Telegram bot under Integrations to reply here.');
  const { ok, code } = await call(token, 'sendPhoto', {
    chat_id: chatId, business_connection_id: account?.connection_id, photo: new File([bytes], 'photo.jpg', { type: 'image/jpeg' }), caption: text || undefined,
  }, 20000);
  return ok || code === null ? { confirmed: ok } : refuse(code, account);
}

/** Throws a UserError that says why Telegram did not take a message. */
function refuse(code, account) {
  if (code === 400 && account?.connection_id) throw new UserError(409, 'Not sent: Telegram lets bots answer here only within 24 hours of the customer\'s last message. Write to them in your Telegram app.');
  if (isTokenError(code) && account?.bot_id === PLATFORM_BOT_ID) {
    reportProblem('Telegram token of the platform bot', new Error(`Telegram answered ${code}`));
    throw new UserError(503, 'Not sent: our connection to Telegram has a problem. Answer in your Telegram app for now.');
  }
  if (isTokenError(code)) throw new UserError(409, 'Telegram no longer accepts your bot token. Connect the bot again under Integrations.');
  if (code === 403) throw new UserError(409, 'Not sent: this customer has blocked the bot or never opened it.');
  if (code === 429) throw new UserError(429, 'Not sent: Telegram asks you to slow down. Try again in a minute.');
  throw new UserError(502, 'Not sent: Telegram refused the message.');
}

async function isConnectedBot(businessId, botId) {
  return !!(await db('channel_connections').where({ business_id: businessId, channel: 'telegram', external_id: botId }).first('id'));
}

export { PLATFORM_BOT_ID, mayWorkLater, tokenFor, getPlatformBot, hasPlatformBot, platformWebhookUrl, registerPlatformBot, refreshShopBots, shopUrl, draftSender, download, canBeCaption, callBot, fit, canConnect, getConnection, isConnectedBot, connect, disconnect, dropBot, sendMessage, sendPhoto, sendPictures };
