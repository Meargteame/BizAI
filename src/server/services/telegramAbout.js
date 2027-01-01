/**
 * What a message on Telegram is about when its text alone does not say it:
 * "How much is this?" under a post, or the first question of someone who came
 * from a product. It is stored in messages.about and told to the AI.
 */
import db from '../db/connection.js';
import { isUuid } from '../lib/tenant.js';
import { telegramText } from '../lib/telegramText.js';
import { withPictures } from './productImages.js';

const MAX_QUOTE = 400;
const VISIT_HOURS = 3;

const cut = (text) => (text.length > MAX_QUOTE ? `${text.slice(0, MAX_QUOTE - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : text);
const replyingTo = (text) => `Replying to: "${cut(text.trim())}"`;
/** For messages.about, which has room for 500 characters. */
export const cameFrom = (product) => `Came from the product: ${cut(product.name)}`;

/** What was found in a post of one of the shop's channels, see telegramChannels.js. */
async function productsInPost(businessId, chat, messageId) {
  if (chat?.type !== 'channel' || !Number.isSafeInteger(messageId)) return [];
  const post = await db('telegram_channel_posts as p').join('telegram_channels as c', 'c.id', 'p.channel_id')
    .where({ 'c.business_id': businessId, 'c.chat_id': String(chat.id), 'p.message_id': messageId }).whereNotNull('c.approved_at').first('p.found');
  return post?.found.products?.map((p) => p.name) || [];
}

const isText = (text) => typeof text === 'string' && !!text.trim();

/** The text for messages.about, or null. */
export async function aboutOf(businessId, message) {
  const { reply_to_message: replied, external_reply: external, quote, forward_origin: origin } = message;
  if (replied) {
    const text = telegramText(replied);
    if (isText(text)) return replyingTo(text);
  }
  if (external) { // a post or message from another chat
    const names = await productsInPost(businessId, external.chat, external.message_id);
    if (names.length) return `Replying to a post about: ${cut(names.join('; '))}`;
  }
  if (isText(quote?.text)) return replyingTo(quote.text);
  if (origin?.type === 'channel' && !message.text && !message.caption) { // one picture of several, for example
    const names = await productsInPost(businessId, origin.chat, origin.message_id);
    if (names.length) return `A post about: ${cut(names.join('; '))}`;
  }
  return null;
}

/** Remembers where someone came from until their first message. */
export async function rememberVisit(businessId, userId, productId) {
  const visit = { product_id: productId, created_at: new Date() };
  await db('telegram_visits').where({ business_id: businessId }).where('created_at', '<', db.raw('now() - make_interval(hours => ?)', [VISIT_HOURS])).del();
  await db('telegram_visits').insert({ business_id: businessId, user_id: String(userId), ...visit }).onConflict(['business_id', 'user_id']).merge(visit);
}

/** The text for messages.about, or null. The visit counts once. */
export async function takeVisit(businessId, userId) {
  const mine = { business_id: businessId, user_id: String(userId) };
  const [visit] = await db('telegram_visits').where(mine).del()
    .returning(['product_id', db.raw('created_at > now() - make_interval(hours => ?) as is_recent', [VISIT_HOURS])]);
  const product = visit?.is_recent && await db('products').where({ id: visit.product_id, business_id: businessId }).first('name');
  return product ? cameFrom(product) : null;
}

/** A product of this shop that customers can buy, with its `pictures`, or null. */
export async function findProduct(businessId, id) {
  const products = isUuid(id) ? await db('products').where({ id, business_id: businessId, is_available: true }).select('id', 'name', 'image_url') : [];
  return (await withPictures(products))[0] || null;
}
