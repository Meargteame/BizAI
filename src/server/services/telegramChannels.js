/**
 * Channels where a seller posts products. The bot is an administrator there,
 * so Telegram sends it every new or edited post, and prices in the shop follow
 * by themselves. A price that is not clear is never guessed: the seller is told.
 *
 * Anybody can add a bot to a channel. So a channel only counts when someone the
 * shop knows added it, or after the owner has allowed it.
 */
import crypto from 'node:crypto';
import db from '../db/connection.js';
import { later } from '../lib/later.js';
import { reportProblem } from '../lib/alerts.js';
import { alertPost } from './ownerAlerts.js';
import { addPicture } from './productImages.js';
import { readPost } from './postReader.js';
import { sameName } from './productImport.js';
import { saveProducts } from './productSave.js';
import * as telegram from './telegram.js';
import { fullName } from './telegramAccounts.js';

const MAX_WAITING = 10; // strangers must not be able to fill the list

const isKnownIn = async (business, userId) => business.owner_chat_id === userId
  || !!await db('telegram_accounts').where({ business_id: business.id, user_id: userId }).whereNotNull('approved_at').first('id');

/** The shop of someone who uses the platform's bot, or null when that is not clear. */
export async function shopOf(userId) {
  const account = await db('telegram_accounts').where({ bot_id: telegram.PLATFORM_BOT_ID, user_id: userId }).whereNotNull('approved_at').first('business_id');
  const shops = await db('businesses').where(account ? { id: account.business_id } : { owner_bot_id: telegram.PLATFORM_BOT_ID, owner_chat_id: userId }).limit(2);
  return shops.length === 1 ? shops[0] : null;
}

/** The bot was added to a channel or removed. `business` is null for the platform's bot. */
export async function handleMembership(business, botId, { chat, from, new_chat_member: member }) {
  if (chat?.type !== 'channel' || !Number.isSafeInteger(from?.id)) return;
  const place = { bot_id: botId, chat_id: String(chat.id) };
  const names = { title: String(chat.title || 'Channel').slice(0, 255), username: chat.username || null };
  if (member?.status !== 'administrator') {
    await db('telegram_channels').where(place).del();
    return;
  }
  // It stays with its shop when another administrator changes something.
  if (await db('telegram_channels').where(place).update(names)) return;

  const userId = String(from.id);
  const tell = (text) => telegram.callBot(business?.id || null, botId, 'sendMessage', { chat_id: from.id, text });
  const shop = business || await shopOf(userId);
  if (!shop) {
    await tell(`I do not know which shop "${names.title}" belongs to, so I do not read it. In Sellumi, open Integrations and connect your Telegram first. Then remove me from the channel and add me again.`);
    return;
  }
  const known = await isKnownIn(shop, userId);
  await db('telegram_channels').insert({ business_id: shop.id, ...place, ...names, added_by: userId, added_by_name: `${fullName(from)}${from.username ? ` @${from.username}` : ''}`.slice(0, 255), approved_at: known ? new Date() : null }).onConflict(['bot_id', 'chat_id']).ignore();
  await db('telegram_channels').where({ business_id: shop.id, approved_at: null }).whereNotIn('id', db('telegram_channels')
    .where({ business_id: shop.id, approved_at: null }).orderBy('created_at', 'desc').limit(MAX_WAITING).select('id')).del();
  await tell(known
    ? `I now read new posts in "${names.title}" for the shop "${shop.name}". When a post has a product with a clear price, I save it under Products and tell you here.\n\nFor older posts, open Products in Sellumi and press Paste a list.`
    : `Almost done: allow the channel "${names.title}" in Sellumi under Integrations.`);
}

/** Telegram has every photo in several sizes, smallest first. */
const fileOf = (sizes) => (sizes.filter((s) => s.width <= 1300 && (s.file_size || 0) <= 900000).at(-1) || sizes[0]).file_id;

const albumOf = (post) => String(post.media_group_id || post.message_id);

/**
 * Telegram sends each photo of a post on its own, in any order, and the text
 * with only one of them. So every photo waits here until it is known which
 * product the post is about: `productId` comes with the photo that has the text.
 * Sellers can also give each photo a text of its own: then it stays with that product.
 */
async function keepPhoto(channel, post, productId = null) {
  const photos = () => db('telegram_album_photos');
  await photos().where({ channel_id: channel.id }).where('created_at', '<', db.raw("now() - interval '1 day'")).del(); // no product came
  const row = { channel_id: channel.id, message_id: post.message_id, album_id: albumOf(post), file_id: fileOf(post.photo), product_id: productId };
  await photos().insert(row).onConflict(['channel_id', 'message_id']).merge(['product_id']);
}

/** Gives the product of a post the photos that wait for it. Each is taken only once, even when they all arrive together. */
async function addPhotos(channel, botId, album) {
  const photos = () => db('telegram_album_photos').where({ channel_id: channel.id, album_id: album });
  const text = await photos().whereNotNull('product_id').orderBy('message_id').first('product_id', 'message_id');
  if (!text) return;
  const waiting = await photos().whereNull('added_at').update({ added_at: new Date() }).returning(['message_id', 'file_id', 'product_id']);
  for (const { message_id: id, file_id: file, product_id: own } of waiting.sort((a, b) => a.message_id - b.message_id)) {
    const bytes = await telegram.download(channel.business_id, botId, file);
    if (bytes) await addPicture(channel.business_id, own || text.product_id, bytes, { place: own ? 0 : id - text.message_id });
  }
}

const logPhotoError = (err) => reportProblem('Photo of a channel post', err);

const hashOf = (text) => crypto.createHash('sha256').update(text).digest('base64url');

/** A new or edited post. */
export async function handlePost(botId, post, { edited = false } = {}) {
  if (post.chat?.type !== 'channel' || post.forward_origin) return; // someone else's post
  if (post.via_bot && [botId, telegram.PLATFORM_BOT_ID].includes(String(post.via_bot.id))) return; // shared from the products
  const channel = await db('telegram_channels').where({ bot_id: botId, chat_id: String(post.chat.id) }).whereNotNull('approved_at').first();
  if (!channel) return;
  const text = post.text ?? post.caption;
  if (typeof text !== 'string') {
    if (edited || !post.media_group_id || !Array.isArray(post.photo)) return;
    await keepPhoto(channel, post);
    later(() => addPhotos(channel, botId, albumOf(post)).catch(logPhotoError));
    return;
  }
  const { business_id: businessId, id: channelId } = channel;
  const row = { channel_id: channelId, message_id: post.message_id };
  const earlier = (await db('telegram_channel_posts').where(row).first('found'))?.found;
  // Telegram also reports edits of posts from before the channel was added,
  // which can have old prices, and edits that did not change the text.
  if ((edited && !earlier && post.date * 1000 < new Date(channel.created_at)) || earlier?.hash === hashOf(text)) return;

  const products = await db('products').where({ business_id: businessId }).select('name', 'description', 'category');
  const found = await readPost(businessId, text, products, earlier && [...earlier.products.map((p) => p.name), ...earlier.unclear]);
  const tell = async (result) => alertPost(await db('businesses').where({ id: businessId }).first(), channel.title, result);
  if (!found) {
    later(() => tell({ added: [], updated: [], unclear: [], unread: true }).catch((err) => reportProblem('Channel post', err)));
    return;
  }

  // "Sold out" counts without a price too, but only for a product the shop has.
  const usable = found.filter((p) => !p.note || !p.is_available).map((p) => ({ ...p, knownOnly: !!p.note }));
  const unclear = found.filter((p) => p.note && p.is_available);
  const read = {
    hash: hashOf(text), unclear: unclear.map((p) => p.name),
    products: usable.map(({ name, price, currency, is_available, description }) => ({ name, price, currency, is_available, description })),
  };
  // Posts read by an earlier version have no description stored: an edit of one must not look like a change to everything
  const isSame = (x, y) => sameName(x.name, y.name) && x.price === y.price && x.currency === y.currency && x.is_available === y.is_available && (x.description === undefined || (x.description || null) === (y.description || null));
  const saved = await db.transaction(async (trx) => {
    await trx('businesses').where({ id: businessId }).forUpdate().first('id'); // one post at a time
    const now = (await trx('telegram_channel_posts').where(row).first('found'))?.found;
    if (now?.hash !== earlier?.hash) return null; // Telegram has sent it twice
    const result = await saveProducts(trx, businessId, usable.filter((p) => !earlier?.products.some((e) => isSame(e, p))));
    await trx('telegram_channel_posts').insert({ ...row, found: JSON.stringify(read) }).onConflict(['channel_id', 'message_id']).merge();
    return result;
  });
  if (!saved) return;

  later(async () => {
    const changed = [...saved.added, ...saved.updated];
    if (found.length === 1 && changed.length === 1 && !changed[0].image_url && Array.isArray(post.photo)) {
      await keepPhoto(channel, post, changed[0].id).then(() => addPhotos(channel, botId, albumOf(post))).catch(logPhotoError);
    }
    await tell({ ...saved, unclear: unclear.filter((p) => !earlier?.unclear.some((name) => sameName(name, p.name))) })
      .catch((err) => reportProblem('Channel post', err));
  });
}

export const listChannels = async (businessId, botIds) => (await db('telegram_channels')
  .where({ business_id: businessId }).whereIn('bot_id', botIds).orderBy('created_at'))
  .map((c) => ({ id: c.id, title: c.title, username: c.username, added_by: c.added_by_name, approved: !!c.approved_at }));

export const approveChannel = (businessId, id) => db('telegram_channels').where({ business_id: businessId, id }).update({ approved_at: new Date() });

/** The products stay. The bot also leaves the channel, if Telegram lets it. */
export async function removeChannel(businessId, id) {
  const [channel] = await db('telegram_channels').where({ business_id: businessId, id }).del().returning('*');
  if (channel) await telegram.callBot(businessId, channel.bot_id, 'leaveChat', { chat_id: channel.chat_id });
  return !!channel;
}
