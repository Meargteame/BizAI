/**
 * People's own Telegram accounts, connected to a shop's bot with what Telegram
 * calls Secretary Mode. The bot then sees and answers their private chats.
 *
 * Anybody can connect any bot to their account, so a connection does nothing
 * until the shop's owner approves it. Telegram's terms also ask for that: the
 * chats go to another company, the AI provider.
 */
import db from '../db/connection.js';
import * as telegram from './telegram.js';

const MAX_WAITING = 10; // strangers must not be able to fill the list

const fullName = (user) => [user.first_name, user.last_name].filter(Boolean).join(' ') || user.username || 'Telegram account';

/** Stores what Telegram says about a connection. An approval stays with the person. */
export async function saveConnection(businessId, botId, connection) {
  const { id, user, user_chat_id, rights, is_enabled } = connection;
  const known = {
    bot_id: botId,
    connection_id: id,
    user_chat_id: String(user_chat_id),
    name: fullName(user).slice(0, 255),
    username: user.username || null,
    can_reply: !!rights?.can_reply,
    is_enabled: !!is_enabled,
    updated_at: new Date(),
  };
  const [account] = await db('telegram_accounts')
    .insert({ business_id: businessId, user_id: String(user.id), ...known })
    .onConflict(['business_id', 'user_id']).merge(known)
    .returning('*');
  await db('telegram_accounts').where({ business_id: businessId, approved_at: null }).whereNotIn('id', db('telegram_accounts')
    .where({ business_id: businessId, approved_at: null }).orderBy('updated_at', 'desc').limit(MAX_WAITING).select('id')).del();
  return account;
}

/** The account a message came through, or null. Asks Telegram when it is not known yet. */
export async function findByConnection(businessId, botId, connectionId) {
  const account = await db('telegram_accounts').where({ business_id: businessId, bot_id: botId, connection_id: connectionId }).first();
  if (account) return account;
  const { ok, result } = await telegram.callBot(businessId, 'getBusinessConnection', { business_connection_id: connectionId });
  return ok && result?.user ? saveConnection(businessId, botId, result) : null;
}

export const isActive = (account) => !!account?.approved_at && account.is_enabled;

export async function listAccounts(businessId, botId) {
  const rows = await db('telegram_accounts').where({ business_id: businessId, bot_id: botId }).orderBy('created_at');
  return rows
    .filter((a) => a.is_enabled || a.approved_at)
    .map((a) => ({ id: a.id, name: a.name, username: a.username, approved: !!a.approved_at, enabled: a.is_enabled, can_reply: a.can_reply }));
}

export async function setApproved(businessId, id, approved) {
  const [account] = await db('telegram_accounts').where({ id, business_id: businessId })
    .update({ approved_at: approved ? new Date() : null }).returning('id');
  return !!account;
}

/** Why a conversation of such an account cannot be answered, or null. */
export async function findAccountProblem(conv) {
  const account = conv.telegram_account_id && await db('telegram_accounts').where({ id: conv.telegram_account_id, business_id: conv.business_id }).first();
  if (!account) return { problem: 'This Telegram account is no longer connected. Answer in your Telegram app.' };
  if (!account.approved_at) return { problem: 'You stopped Sellumi.ai for this Telegram account. Allow it again under Integrations, or answer in your Telegram app.' };
  if (!account.is_enabled) return { problem: 'The bot was removed from this Telegram account. Add it again in Telegram under Settings, Chat Automation.' };
  if (!account.can_reply) return { problem: 'The bot may read this chat but not answer. Allow replies in Telegram under Settings, Chat Automation.' };
  return { problem: null, account };
}
