/**
 * The one bot of the platform. Sellers connect their own Telegram account to
 * it, so they need no bot of their own. It serves every shop, so each update
 * has to be led to the shop that the account belongs to.
 *
 * An account joins a shop with a link from the shop's dashboard and a button
 * in Telegram. The person whose chats are shared presses it, and a connected
 * account never moves to another shop by itself: otherwise a stranger's link
 * could take over a seller's customers.
 *
 * It also makes bots for shops that want one of their own. Such a bot belongs
 * to the seller, and Telegram gives its token to this bot.
 */
import crypto from 'node:crypto';
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { safeEqual } from '../lib/webhookAuth.js';
import { isUuid } from '../lib/tenant.js';
import { telegramText } from '../lib/telegramText.js';
import { handleOwnerReply } from './ownerReplies.js';
import * as telegram from './telegram.js';
import { findLinkedAccount, fullName, saveLinkedConnection } from './telegramAccounts.js';
import * as channels from './telegramChannels.js';
import { handleInlineQuery } from './telegramInline.js';
import * as updates from './telegramUpdates.js';

const LINK_MINUTES = 15;
const BOT = telegram.PLATFORM_BOT_ID;
const DEAD_LINK = 'This link does not work any more. Make a new one in Sellumi under Integrations.';

const sign = (kind, id, expires) => crypto.createHmac('sha256', config.channelWebhookSecret)
  .update(`platform-bot:${BOT}:${kind}:${id}:${expires}`).digest('base64url').slice(0, 22);

/** The shop, a time and a signature, in at most 49 characters: Telegram allows 64 with what comes before it. */
function makeCode(kind, businessId) {
  const id = Buffer.from(businessId.replaceAll('-', ''), 'hex').toString('base64url');
  const expires = Math.floor(Date.now() / 60000 + LINK_MINUTES).toString(36);
  return `${id}${sign(kind, id, expires)}${expires}`;
}

/** The shop a code was made for, or null. */
async function readCode(kind, code) {
  const [, id, signature, expires] = String(code).match(/^([\w-]{22})([\w-]{22})([0-9a-z]{1,5})$/) || [];
  if (!id || !safeEqual(signature, sign(kind, id, expires)) || parseInt(expires, 36) < Date.now() / 60000) return null;
  const businessId = Buffer.from(id, 'base64url').toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  return await db('businesses').where({ id: businessId }).first() || null;
}

/** `kind` is "connect" for an account and its chats, "alerts" for messages to the owner only, or "newbot" to make a bot for the shop. */
export const platformLink = (kind, businessId, username) => `https://t.me/${username}?start=${kind}_${makeCode(kind, businessId)}`;

const howToAdd = (username) => `In Telegram, open Settings, then Edit, then Chat Automation, and add @${username}. Choose the chats with customers, leave out family and friends, and allow the bot to reply.`;

const myUsername = async () => (await telegram.getPlatformBot())?.username || 'this bot';

const elsewhere = 'This Telegram account is already connected to a shop in Sellumi. To move it, send /stop here first, then open the link again.';

/** The first person who connects also gets the alerts, unless they already go to someone. */
async function getsAlerts(business) {
  if (business.owner_chat_id && await telegram.tokenFor(business.id, business.owner_bot_id)) return false;
  return !await db('telegram_accounts').where({ business_id: business.id, bot_id: BOT }).first('id');
}

async function askToConnect(business, from) {
  const account = await db('telegram_accounts').where({ bot_id: BOT, user_id: String(from.id) }).first();
  if (account && account.business_id !== business.id) return { text: elsewhere };
  return {
    text: `Connect your Telegram account to the shop "${business.name}"?\n\nThen Sellumi saves the chats you share with this bot and sends them to Google's Gemini AI to write answers. Everybody who runs this shop in Sellumi can read them.${await getsAlerts(business) ? ' I will also write to you here when a customer of the shop needs you.' : ''}\n\nOnly continue if this is your shop and you opened this link yourself.`,
    reply_markup: { inline_keyboard: [[
      { text: '✅ Connect', callback_data: `connect:${makeCode('connect', business.id)}` }, { text: 'No', callback_data: 'cancel' },
    ]] },
  };
}

/** Resolves to what the person is told. */
async function connectAccount(business, from) {
  const mine = { bot_id: BOT, user_id: String(from.id) };
  const known = { name: fullName(from).slice(0, 255), username: from.username || null, user_chat_id: String(from.id), approved_at: new Date(), updated_at: new Date() };
  const alerts = await getsAlerts(business);
  try {
    const linked = await db.transaction(async (trx) => {
      const account = await trx('telegram_accounts').where(mine).forUpdate().first();
      if (account && account.business_id !== business.id) return null;
      if (account) await trx('telegram_accounts').where({ id: account.id }).update(known);
      else {
        // The same person may have used the shop's own bot before.
        const fresh = { ...known, bot_id: BOT, connection_id: null, can_reply: false, is_enabled: false };
        await trx('telegram_accounts').insert({ business_id: business.id, user_id: mine.user_id, ...fresh }).onConflict(['business_id', 'user_id']).merge(fresh);
      }
      if (alerts) await trx('businesses').where({ id: business.id }).update({ owner_chat_id: String(from.id), owner_bot_id: BOT });
      return { ready: !!account?.is_enabled };
    });
    if (!linked) return elsewhere;
    return linked.ready ? `Connected to "${business.name}".`
      : `Connected to "${business.name}". One step is left:\n\n${howToAdd(await myUsername())}\n\nIf I am already added there, you are done.\n\nTo end this at any time, send /stop here.`;
  } catch (err) {
    if (err.code === '23505') return elsewhere; // two links at the same moment
    throw err;
  }
}

/** A username Telegram accepts: 5 to 32 letters, digits and underscores, ending in "bot". People can change it. */
function suggestUsername(slug) {
  const name = slug.replace(/[^a-z0-9]+/g, '_').replace(/^_+/, '');
  return `${(/^[a-z]/.test(name) ? name : `shop_${name}`).slice(0, 28).replace(/_+$/, '')}_bot`;
}

/** At most `max` characters, without half an emoji at the end. */
const clip = (text, max) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');

async function askForNewBot(business) {
  const old = await telegram.getConnection(business.id);
  return {
    text: `Make a bot for the shop "${business.name}"?\n\nYou choose its name, and it belongs to you. Customers write to it, and the AI answers them. Everybody who runs this shop in Sellumi can read those chats.${old ? `\n\nIt takes the place of @${old.username}, which then stops answering.` : ''}\n\nOnly continue if this is your shop and you opened this link yourself.`,
    reply_markup: { inline_keyboard: [[
      { text: '✅ Continue', callback_data: `newbot:${makeCode('newbot', business.id)}` }, { text: 'No', callback_data: 'cancel' },
    ]] },
  };
}

/** Telegram asks for the name and makes the bot. Then handleManagedBot() hears of it. */
async function offerNewBot(business, person) {
  const shared = await telegram.getPlatformBot();
  if (!shared?.canMakeBots) return { text: 'Making bots is not possible right now. Please try again later.' };
  const request = { business_id: business.id, created_at: new Date() };
  await db('telegram_bot_requests').insert({ user_id: String(person.id), ...request }).onConflict('user_id').merge(request);
  return {
    text: `Now choose a name and a username. The next bot you make is for "${business.name}".`,
    reply_markup: { inline_keyboard: [[
      { text: '🤖 Create my bot', url: `https://t.me/newbot/${shared.username}/${suggestUsername(business.slug)}?name=${encodeURIComponent(clip(business.name, 64))}` },
    ]] },
  };
}

const WAITS_HOURS = 24;

/** Someone made a bot with ours, or the token or owner of one has changed. */
async function handleManagedBot({ user, bot }) {
  if (!Number.isSafeInteger(user?.id) || !Number.isSafeInteger(bot?.id)) return null;
  const botId = String(bot.id);
  const tell = (text) => telegram.callBot(null, BOT, 'sendMessage', { chat_id: user.id, text });
  const byHand = `sign in at ${config.publicUrl}, open Integrations, press "Set up" next to "Your shop's bot", choose "I already have a bot" and paste its token from @BotFather.`;
  const connected = await db('channel_connections').where({ channel: 'telegram', external_id: botId }).first('business_id');
  const request = await db('telegram_bot_requests').where({ user_id: String(user.id) })
    .where('created_at', '>', db.raw('now() - make_interval(hours => ?)', [WAITS_HOURS])).first('business_id');
  const isNew = request && (!connected || connected.business_id === request.business_id); // connected: an attempt that was cut short
  if (!isNew && !connected) {
    await tell(`@${bot.username} is not connected to a shop. To connect it, ${byHand}`);
    return null;
  }

  const { ok, code, result: token } = await telegram.callBot(null, BOT, 'getManagedBotToken', { user_id: bot.id });
  if (!ok && telegram.mayWorkLater(code)) return 'busy';
  if (!isNew) {
    // A new token is how an owner locks everybody out, so the shop does not get it by itself.
    if (ok && (await telegram.getConnection(connected.business_id))?.token === token) return null;
    await telegram.dropBot(connected.business_id, botId);
    await tell(`The token of @${bot.username} has changed, so it no longer answers customers. To connect it again, ${byHand}`);
    return null;
  }

  try {
    if (!ok) throw new UserError(403, 'Telegram did not give me access to it.');
    await telegram.connect(request.business_id, token);
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    if ([429, 502].includes(err.status)) return 'busy';
    await tell(`Your bot could not be connected: ${err.message}`);
    return null;
  }
  const { name } = await db('businesses').where({ id: request.business_id }).first('name');
  // What people see before they write. The seller can change it in @BotFather.
  const describe = (method, params) => telegram.callBot(request.business_id, botId, method, params);
  await describe('setMyDescription', { description: clip(`Ask ${name} about products, prices and opening hours. An AI answers at any time, and the shop can join in.`, 512) });
  await describe('setMyShortDescription', { short_description: clip(`An AI answers for ${name}.`, 120) });
  await tell(`🎉 @${bot.username} is ready and answers for "${name}".\n\nShare this link with your customers: https://t.me/${bot.username}\n\nIt is yours: change its picture and texts in @BotFather.`);
  // Last, so that nothing above is left out when this is cut short and sent again
  await db('telegram_bot_requests').where({ user_id: String(user.id), business_id: request.business_id }).del();
  return null;
}

async function disconnectAccount(from) {
  const removed = await db('telegram_accounts').where({ bot_id: BOT, user_id: String(from.id) }).del();
  const alerts = await db('businesses').where({ owner_bot_id: BOT, owner_chat_id: String(from.id) }).update({ owner_chat_id: null, owner_bot_id: null });
  const left = await db('telegram_channels').where({ bot_id: BOT, added_by: String(from.id) }).del();
  return removed || alerts || left
    ? 'Done. I no longer read or answer your chats, read no channel you added me to, and send you no alerts. You can also remove me in Telegram under Settings, Edit, Chat Automation. Chats saved before stay in Sellumi until you delete them there.'
    : 'Nothing is connected here.';
}

/** Someone writes to the bot itself. Resolves to the answer, "busy" when Telegram should send it again later, or null. */
export async function handleMessage(message, updateId) {
  const { chat, from } = message;
  const text = telegramText(message);
  if (text === null || chat?.type !== 'private' || !Number.isSafeInteger(from?.id) || chat.id !== from.id || from.is_bot) return null;
  const answered = await handleOwnerReply(BOT, updateId, message);
  if (answered) return answered === 'busy' ? 'busy' : null;

  if (/^\/stop(@\w+)?\s*$/.test(text)) return { text: await disconnectAccount(from) };
  const [, kind, code] = text.match(/^\/start(?:@\w+)?\s+(connect|alerts|newbot)_(\S+)\s*$/) || [];
  if (!kind) {
    if (/^\/start(@\w+)?\s+bizChat/.test(text)) return { text: `Your chats are at ${config.publicUrl}/conversations` };
    if (!text.startsWith('/') && await db('businesses').where({ owner_bot_id: BOT, owner_chat_id: String(from.id) }).first('id')) {
      return { text: 'To answer a customer, reply to my message about them: hold it, or swipe it to the left, and choose Reply.' };
    }
    return { text: `I help shops answer their customers on Telegram. To use me for your shop, sign in at ${config.publicUrl} and open Integrations.\n\nIf you want to ask a shop something, please write to the shop itself.` };
  }
  const business = await readCode(kind, code);
  if (!business) return { text: DEAD_LINK };
  if (kind === 'connect') return askToConnect(business, from);
  if (kind === 'newbot') return askForNewBot(business);
  await db('businesses').where({ id: business.id }).update({ owner_chat_id: String(from.id), owner_bot_id: BOT });
  return { text: `Done! I will tell you here when a customer of ${business.name} needs you or an answer waits for your OK.` };
}

async function handleButton(query) {
  const [, kind, code] = String(query.data).match(/^(connect|newbot):(\S+)$/) || [];
  if (code || query.data === 'cancel') {
    const business = code && await readCode(kind, code);
    let answer = { text: 'Nothing was connected.' };
    if (code && !business) answer = { text: DEAD_LINK };
    else if (kind === 'connect') answer = { text: await connectAccount(business, query.from) };
    else if (kind === 'newbot') answer = await offerNewBot(business, query.from);
    await telegram.callBot(null, BOT, 'answerCallbackQuery', { callback_query_id: query.id });
    if (query.message) await telegram.callBot(null, BOT, 'editMessageText', { chat_id: query.message.chat.id, message_id: query.message.message_id, ...answer });
    return;
  }
  // "Send" or "Skip" under a draft, or "Let the AI answer" with the ID of the chat. One person can get the alerts of several shops.
  const [, kindOfRow, rowId] = String(query.data).match(/^([ob]):\w+:([0-9a-f-]{36})(?::\w+)?$/) || [];
  const [, messageId] = String(query.data).match(/^\w+:([0-9a-f-]{36})$/) || [];
  const mine = () => db('businesses').where({ owner_bot_id: BOT, owner_chat_id: String(query.from.id) });
  const business = (isUuid(rowId) && await mine().whereIn('id', db(kindOfRow === 'o' ? 'orders' : 'appointments').where({ id: rowId }).select('business_id')).first())
    || (isUuid(messageId) && query.data.startsWith('report:') && await mine().where({ id: messageId }).first())
    || (isUuid(messageId) && await mine().whereIn('id', db('conversations').where({ ai_draft_for: messageId }).orWhere({ id: messageId }).select('business_id')).first()) || await mine().first();
  await updates.handleButton(business || {}, BOT, query);
}

async function handleConnection(connection) {
  if (!Number.isSafeInteger(connection?.user?.id) || typeof connection.id !== 'string') return;
  const before = await db('telegram_accounts').where({ bot_id: BOT, user_id: String(connection.user.id) }).first();
  const account = await saveLinkedConnection(connection);
  const tell = (text) => telegram.callBot(null, BOT, 'sendMessage', { chat_id: connection.user_chat_id, text });
  if (!connection.is_enabled) return;
  if (!account) {
    await tell(`I do not know which shop this is yet, so I read and answer nothing. Sign in at ${config.publicUrl}, open Integrations and connect your Telegram there.`);
  } else if (account.approved_at && !(before.is_enabled && before.can_reply === account.can_reply)) {
    await tell(account.can_reply
      ? 'All set! When a customer writes to you, I prepare an answer.'
      : 'Almost done: I can read the chats you chose, but not answer. Allow replies in Telegram under Settings, Edit, Chat Automation.');
  }
}

/** Everything but messages to the bot itself. Resolves to "busy" when Telegram should send it again later. */
export async function handleUpdate(update) {
  if (update.callback_query) return handleButton(update.callback_query);
  if (update.business_connection) return handleConnection(update.business_connection);
  if (update.inline_query) return handleInlineQuery(null, BOT, update.inline_query);
  if (update.managed_bot) return handleManagedBot(update.managed_bot);
  if (update.my_chat_member) return channels.handleMembership(null, BOT, update.my_chat_member);
  if (update.channel_post) return channels.handlePost(BOT, update.channel_post);
  if (update.edited_channel_post) return channels.handlePost(BOT, update.edited_channel_post, { edited: true });

  const { business_message: written, edited_business_message: edited, deleted_business_messages: deleted } = update;
  const connectionId = (written || edited || deleted)?.business_connection_id;
  // Chats of an account that belongs to no shop are neither stored nor answered.
  const account = typeof connectionId === 'string' && await findLinkedAccount(connectionId);
  if (account === 'busy') return 'busy';
  if (!account) return null;
  const business = await db('businesses').where({ id: account.business_id }).first();
  if (written) return updates.handleBusinessMessage(business, BOT, update.update_id, written);
  if (edited) return updates.handleEditedMessage(business, BOT, edited);
  return updates.handleDeletedMessages(business, deleted);
}
