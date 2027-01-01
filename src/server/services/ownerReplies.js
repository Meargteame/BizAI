/** The owner answers a customer in Telegram, by replying to the message that told them about it. */
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { telegramFile } from '../lib/telegramText.js';
import * as webhookAuth from '../lib/webhookAuth.js';
import { isDraftMode } from './drafts.js';
import { sendReply } from './inbox.js';
import { customerName, rememberAlert, resumeButton, tellOwner } from './ownerAlerts.js';
import * as telegram from './telegram.js';

/** The chat that a message of the owner answers, or null when it answers no alert. */
async function findTarget(botId, message) {
  const { chat, from, reply_to_message: alert } = message;
  if (!alert || !botId || chat?.type !== 'private' || chat.id !== from?.id) return null;
  const known = await db('owner_alerts').where({ bot_id: botId, chat_id: String(chat.id), message_id: alert.message_id }).first();
  // Someone who no longer gets the alerts of this shop may not write to its customers either.
  const business = known && await db('businesses').where({ id: known.business_id, owner_chat_id: String(chat.id) }).first();
  const conv = business && await db('conversations').where({ id: known.conversation_id, business_id: business.id }).first();
  return conv ? { business, conv } : null;
}

/** Resolves to null when this is not a reply to an alert, "busy" when Telegram should send it again later, and else to "done". */
export async function handleOwnerReply(botId, updateId, message) {
  const target = await findTarget(botId, message);
  if (!target) return null;
  const { business, conv } = target;
  const event = { channel: 'telegram', scope: botId === telegram.PLATFORM_BOT_ID ? `bot:${botId}` : business.id, eventId: updateId, businessId: business.id };
  const state = await webhookAuth.claimEvent(event);
  if (state !== 'claimed') return state === 'busy' ? 'busy' : 'done';

  const tell = (text, buttons = []) => tellOwner(business, text, buttons, { conversationId: conv.id });
  try {
    const file = message.photo ? telegramFile(message, botId) : null;
    const photo = file && await telegram.download(business.id, botId, file.file_id);
    if (file && !photo) {
      await tell('Not sent. This photo could not be loaded. Please send a smaller one.');
    } else if (!photo && typeof message.text !== 'string') {
      await tell('Not sent. Please answer with a text or a photo.');
    } else {
      const { warning } = await sendReply(business, conv, photo ? message.caption : message.text, { photo });
      // A second reply can also answer the owner's own message.
      await rememberAlert(business.id, botId, String(message.chat.id), message.message_id, conv.id);
      const quiet = isDraftMode(business, conv.channel) ? '' : ' The AI is quiet in this chat now. I pass on what they write.';
      await tell(warning || `✓ Sent to ${await customerName(conv)}.${quiet}`, quiet ? [[resumeButton(conv.id)]] : []);
    }
  } catch (err) {
    if (!(err instanceof UserError)) {
      await webhookAuth.releaseEvent(event).catch(() => {});
      throw err;
    }
    await tell(`Not sent. ${err.message}`);
  }
  await webhookAuth.completeEvent(event);
  return 'done';
}
