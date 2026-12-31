/** Sending through the WhatsApp Cloud API. All shops share Sellumi.ai's app and token; each has its own number. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { reportProblem } from '../lib/alerts.js';

const API = 'https://graph.facebook.com/v26.0';
const WINDOW_MS = 24 * 60 * 60 * 1000;
const TOO_LATE = 'WhatsApp allows replies only within 24 hours of the customer\'s last message. Call them instead.';

export const canReply = () => !!(config.whatsappAccessToken && config.whatsappAppSecret);

/** Meta's code for "the WhatsApp account that pays for the messages cannot pay". */
export const PAYMENT_PROBLEM = 131042;

export const reportPaymentProblem = () => reportProblem('WhatsApp payment', new Error(`WhatsApp does not send because of a payment problem: ${PAYMENT_PROBLEM}`));

/**
 * A chat belongs to a customer and to the shop's number they wrote to. The
 * customer is Meta's ID for them, such as "ET.123", or else a phone number.
 */
export const chatIdOf = (phoneNumberId, customer) => `${phoneNumberId}:${customer}`;

/** Why nobody can write in this chat, or null. */
export async function findProblem(conv) {
  if (!canReply()) return 'Sellumi.ai cannot reply on WhatsApp yet. The administrator needs to set WHATSAPP_ACCESS_TOKEN.';
  const [number] = (conv.external_chat_id || '').split(':');
  const linked = number && await db('channel_connections').where({ business_id: conv.business_id, channel: 'whatsapp', external_id: number }).first('id');
  if (!linked) return 'This WhatsApp number is not connected to your shop any more.';
  const last = await db('messages').where({ conversation_id: conv.id, role: 'user' }).orderBy('created_at', 'desc').first('created_at');
  return last && Date.now() - last.created_at < WINDOW_MS ? null : TOO_LATE;
}

/**
 * Resolves to WhatsApp's message ID, or to null when it did not answer, so the
 * message may have arrived. Throws a UserError when it was certainly not sent.
 */
export async function sendMessage(chatId, text) {
  const [number, to] = chatId.split(':');
  const customer = /^\d+$/.test(to) ? { to } : { recipient: to }; // "to" is only for phone numbers
  let body;
  try {
    const response = await fetch(`${API}/${number}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.whatsappAccessToken}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...customer, type: 'text', text: { preview_url: false, body: text } }),
      signal: AbortSignal.timeout(10000),
    });
    body = await response.json();
  } catch (err) {
    console.error(`WhatsApp got no answer: ${err.name}`);
    return null;
  }
  if (body.messages?.[0]?.id) return body.messages[0].id;

  const code = body.error?.code;
  console.error(`WhatsApp refused a message: ${code}`);
  if (code === 131047) throw new UserError(409, `Not sent: ${TOO_LATE}`);
  if ([4, 80007, 130429, 131056].includes(code)) throw new UserError(429, 'Not sent: WhatsApp asks you to slow down. Try again in a minute.');
  if (code === PAYMENT_PROBLEM) {
    reportPaymentProblem();
    throw new UserError(503, 'Not sent: WhatsApp replies are paused because of a payment problem on Sellumi.ai\'s side. There is nothing wrong with your shop. Please try again later.');
  }
  if ([0, 3, 10, 190, 133010].includes(code) || (code >= 200 && code < 300)) {
    reportProblem('WhatsApp sending', new Error(`WhatsApp refused our access: ${code}`));
    throw new UserError(503, 'Not sent: Sellumi.ai\'s connection to WhatsApp has a problem. The administrator needs to fix it.');
  }
  throw new UserError(502, 'Not sent: WhatsApp refused the message.');
}
