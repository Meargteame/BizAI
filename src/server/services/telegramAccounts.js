/**
 * People's own Telegram accounts, connected to the platform's bot or a shop's
 * own with what Telegram calls Secretary Mode. The bot then sees and answers their private chats.
 *
 * Anybody can connect any bot to their account, so a connection does nothing
 * until the shop's owner approves it. Telegram's terms also ask for that: the
 * chats go to another company, the AI provider. For the platform's bot, the
 * person approves it in Telegram, see platformBot.js.
 */
import db from '../db/connection.js';
import * as telegram from './telegram.js';

const MAX_WAITING = 10; // strangers must not be able to fill the list

export const fullName = (user) => [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'Telegram account';

function describe(botId, { id, user, user_chat_id, rights, is_enabled }) {
  return {
    bot_id: botId,
    connection_id: id,
    user_chat_id: String(user_chat_id),
    name: fullName(user).slice(0, 255),
    username: user.username || null,
    can_reply: !!rights?.can_reply,
    is_enabled: !!is_enabled,
    updated_at: new Date(),
  };
}

/** Stores what Telegram says about a connection to a shop's own bot. An approval stays with the person.
 * Someone who has moved to the platform's bot stays there: the old bot still reports that it was removed. */
export async function saveConnection(businessId, botId, connection) {
  const known = describe(botId, connection);
  const [account] = await db('telegram_accounts')
    .insert({ business_id: businessId, user_id: String(connection.user.id), ...known })
    .onConflict(['business_id', 'user_id']).merge(known)
    .where((q) => q.whereNot('telegram_accounts.bot_id', telegram.PLATFORM_BOT_ID || ''))
    .returning('*');
  await db('telegram_accounts').where({ business_id: businessId, approved_at: null }).whereNotIn('id', db('telegram_accounts')
    .where({ business_id: businessId, approved_at: null }).orderBy('updated_at', 'desc').limit(MAX_WAITING).select('id')).del();
  return account || null;
}

/**
 * What Telegram says about a connection: null when it does not exist, and
 * "busy" when Telegram gave no answer, so that the message is not lost.
 */
async function askTelegram(businessId, botId, connectionId) {
  const { ok, code, result } = await telegram.callBot(businessId, botId, 'getBusinessConnection', { business_connection_id: connectionId });
  if (ok) return result?.user ? result : null;
  return telegram.mayWorkLater(code) ? 'busy' : null;
}

/** The account a message came through, null, or "busy". Asks Telegram when it is not known yet. */
export async function findByConnection(businessId, botId, connectionId) {
  const account = await db('telegram_accounts').where({ business_id: businessId, bot_id: botId, connection_id: connectionId }).first();
  if (account) return account;
  const found = await askTelegram(businessId, botId, connectionId);
  return found?.user ? saveConnection(businessId, botId, found) : found;
}

/** The same for the platform's bot. Resolves to null for someone who belongs to no shop. */
export async function saveLinkedConnection(connection) {
  const [account] = await db('telegram_accounts').where({ bot_id: telegram.PLATFORM_BOT_ID, user_id: String(connection.user.id) })
    .update(describe(telegram.PLATFORM_BOT_ID, connection)).returning('*');
  return account || null;
}

/** The account behind a connection to the platform's bot, null when it belongs to no shop, or "busy". */
export async function findLinkedAccount(connectionId) {
  const account = await db('telegram_accounts').where({ bot_id: telegram.PLATFORM_BOT_ID, connection_id: connectionId }).first();
  if (account) return account;
  // Someone can add the bot in Telegram before they connect the shop.
  const found = await askTelegram(null, telegram.PLATFORM_BOT_ID, connectionId);
  return found?.user ? saveLinkedConnection(found) : found;
}

export const isActive = (account) => !!account?.approved_at && account.is_enabled;

export async function listAccounts(businessId, botIds) {
  const rows = await db('telegram_accounts').where({ business_id: businessId }).whereIn('bot_id', botIds).orderBy('created_at');
  return rows
    .filter((a) => a.is_enabled || a.approved_at)
    .map((a) => ({ id: a.id, name: a.name, username: a.username, approved: !!a.approved_at, enabled: a.is_enabled, can_reply: a.can_reply, added: !!a.connection_id, shared: a.bot_id === telegram.PLATFORM_BOT_ID }));
}

export async function removeAccount(businessId, id) {
  const [account] = await db('telegram_accounts').where({ id, business_id: businessId }).del().returning('*');
  if (account) {
    await channelsOf(account).del();
    await stopAlerts(account);
  }
  return !!account;
}

/** Channels someone has added, whose posts change the shop's prices. */
const channelsOf = ({ business_id, bot_id, user_id }) => db('telegram_channels').where({ business_id, bot_id, added_by: user_id });

/** Someone who is stopped or removed must not go on getting the shop's alerts. */
const stopAlerts = ({ business_id: id, bot_id, user_id }) => db('businesses').where({ id, owner_chat_id: user_id })
  .where((q) => q.where({ owner_bot_id: bot_id }).orWhereNull('owner_bot_id')).update({ owner_chat_id: null, owner_bot_id: null });

export async function setApproved(businessId, id, approved) {
  const [account] = await db('telegram_accounts').where({ id, business_id: businessId })
    .update({ approved_at: approved ? new Date() : null }).returning('*');
  if (account && approved) await channelsOf(account).whereNull('approved_at').update({ approved_at: new Date() });
  if (account && !approved) {
    // Except for the owner's: they only stop answers in their own chats.
    const { owner_chat_id } = await db('businesses').where({ id: businessId }).first('owner_chat_id');
    if (owner_chat_id !== account.user_id) await channelsOf(account).update({ approved_at: null });
    await stopAlerts(account);
  }
  return !!account;
}

/** Why a conversation of such an account cannot be answered, or null. */
export async function findAccountProblem(conv) {
  const account = conv.telegram_account_id && await db('telegram_accounts').where({ id: conv.telegram_account_id, business_id: conv.business_id }).first();
  if (!account) return { problem: 'This Telegram account is no longer connected. Answer in your Telegram app.' };
  if (!account.approved_at) return { problem: 'You stopped Sellumi.ai for this Telegram account. Allow it again under Integrations, or answer in your Telegram app.' };
  if (!account.connection_id) return { problem: 'Add the bot to this Telegram account first, in Telegram under Settings, Edit, Chat Automation.' };
  if (!account.is_enabled) return { problem: 'The bot was removed from this Telegram account. Add it again in Telegram under Settings, Edit, Chat Automation.' };
  if (!account.can_reply) return { problem: 'The bot may read this chat but not answer. Allow replies in Telegram under Settings, Edit, Chat Automation.' };
  return { problem: null, account };
}
