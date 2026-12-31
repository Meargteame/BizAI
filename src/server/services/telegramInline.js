/**
 * Inline mode: someone types "@SellumiBot shoes" in any chat, picks a product
 * and sends it there with its picture and price. In the platform's bot a
 * seller finds the products of their own shop. In a shop's bot everybody finds
 * that shop's, which are public anyway.
 */
import config from '../config.js';
import db from '../db/connection.js';
import { matchProducts } from './actions.js';
import { publicPicture } from './productImages.js';
import * as telegram from './telegram.js';
import { shopOf } from './telegramChannels.js';

const MAX_RESULTS = 30; // Telegram allows 50
const CACHE_SECONDS = 10; // prices can change

const priceOf = ({ price, currency }) => (price === null ? 'Ask for the price' : `${Number(price).toLocaleString('en-US')} ${currency || 'ETB'}`);
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '')}…` : text);

/** Where "Ask the shop" leads: its own bot, which then knows the product, or its chat page. */
const askLink = (business, bot, product) => (bot?.token
  ? `https://t.me/${bot.username}?start=p_${product.id}` : `${config.publicUrl}/c/${business.slug}?product=${product.id}`);

function card(business, bot, product) {
  const photo = publicPicture(product.image_url);
  const price = priceOf(product);
  return {
    type: 'article',
    id: product.id,
    title: clip(product.name, 100),
    description: clip([price, product.description].filter(Boolean).join(' · '), 150),
    ...(photo && { thumbnail_url: photo }),
    input_message_content: {
      message_text: [`${product.name}\n${price}`, product.description && clip(product.description, 600), business.name].filter(Boolean).join('\n\n'),
      link_preview_options: photo ? { url: photo, prefer_large_media: true, show_above_text: true } : { is_disabled: true },
    },
    reply_markup: { inline_keyboard: [[{ text: '💬 Ask the shop', url: askLink(business, bot, product) }]] },
  };
}

/** `business` is null for the platform's bot. */
export async function handleInlineQuery(business, botId, { id, from, query }) {
  if (!Number.isSafeInteger(from?.id)) return;
  const answer = (params) => telegram.callBot(business?.id || null, botId, 'answerInlineQuery', { inline_query_id: id, cache_time: CACHE_SECONDS, is_personal: !business, ...params });
  const shop = business || await shopOf(String(from.id));
  if (!shop) {
    await answer({ results: [], button: { text: 'Connect your shop first', start_parameter: 'inline' } });
    return;
  }
  const [products, bot] = await Promise.all([
    db('products').where({ business_id: shop.id, is_available: true }).orderBy('updated_at', 'desc'),
    telegram.getConnection(shop.id),
  ]);
  const text = String(query || '').trim();
  const found = text.length > 1 ? matchProducts(products, text) : products;
  await answer({ results: found.slice(0, MAX_RESULTS).map((p) => card(shop, bot, p)) });
}
