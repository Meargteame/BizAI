/**
 * What the AI can do while it answers a customer. The AI only asks for an
 * action; this code decides. Nothing here can change a price, promise
 * anything to the customer or touch another shop.
 */
import db from '../db/connection.js';
import { later } from '../lib/later.js';
import { fewLeft } from './stock.js';
import { reportProblem } from '../lib/alerts.js';
import { UserError } from '../http.js';
import { normalizePhone, storePhone } from './contacts.js';
import { alertOrder, changeOrder, describeOrder, ordersIn, placeOrder, readItems } from './orders.js';
import { alertWaiting } from './ownerAlerts.js';
import { describeOptions } from './ai.js';
import { publicPicture } from './productImages.js';

/** Shops with more products than this do not send the whole list with every question. */
export const MAX_LISTED_PRODUCTS = 60;

const MAX_FOUND = 10;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const wordsOf = (value) => String(value || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

/** The products that share the most words with `query`, best first. */
export function matchProducts(products, query) {
  // "shoe" also finds "Shoes", and "dresses" finds "Dress"
  const wanted = [...new Set(wordsOf(query))].map((w) => (w.length > 4 ? w.replace(/(?:es|s)$/, '') : w));
  return products
    .map((product) => {
      const name = wordsOf(product.name);
      const rest = wordsOf(`${product.category || ''} ${product.description || ''}`);
      const hits = (words) => wanted.filter((w) => words.some((word) => word.startsWith(w))).length;
      return { product, score: 3 * hits(name) + hits(rest) };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ product }) => product);
}

function findProduct({ products, business }, { query }) {
  const found = matchProducts(products, text(query, 200)).slice(0, MAX_FOUND);
  if (!found.length) {
    return { found: [], categories: [...new Set(products.map((p) => p.category).filter(Boolean))].slice(0, 30), note: 'Nothing matches. Try another word, or say that you could not find it.' };
  }
  return {
    found: found.map((p) => ({
      name: p.name,
      price: p.price === null ? 'unknown, the customer must ask the shop' : `${Number(p.price)} ${p.currency || business.currency || 'ETB'}`,
      available: p.is_available,
      ...(!p.options?.length && fewLeft(p) && { only_left: fewLeft(p) }),
      ...(p.is_available && publicPicture(p.image_url) && { has_picture: true }),
      ...(p.description && { description: p.description }),
      ...(p.options?.length && { options: describeOptions(p, business) }),
    })),
  };
}

/** { phone }, or { reason } when it cannot be used. The AI must not fill in a number that the customer never wrote. */
function readPhone(value, asked) {
  const phone = normalizePhone(value);
  if (!phone) return { reason: 'That is not a complete phone number. Ask the customer to check it.' };
  return asked.replace(/[\s().+-]/g, '').includes(phone.slice(-9)) ? { phone } : { reason: 'The customer has not written this number.' };
}

async function saveContact({ business, conversationId, asked }, args) {
  const { phone, reason } = readPhone(args.phone, asked);
  if (reason) return { saved: false, reason };
  const name = text(args.name, 255);
  const interest = text(args.interest, 500);

  const isNewPhone = await storePhone(business.id, conversationId, { phone, name, interest });
  return { saved: true, phone, always: isNewPhone, alert: `saved their phone number: ${phone}` };
}

async function requestHandoff({ business, conversationId }, args) {
  const reason = text(args.reason, 300) || 'The customer asked for a person';
  await db('conversations').where({ id: conversationId, business_id: business.id })
    .update({ handoff_at: db.fn.now(), handoff_reason: reason });
  return { told_the_shop: true, note: 'The shop sees the request. Now answer everything the customer asked that you can, such as the price or the total, and say that the shop will answer the rest in this chat. Do not promise when.', alert: `passed this on to you: ${reason}` };
}

async function createOrder({ business, conversationId, asked, channel, onOrder }, args) {
  const given = args.phone ? readPhone(args.phone, asked) : {};
  if (given.reason) return { ordered: false, reason: given.reason };
  const name = text(args.name, 255);
  const conv = await db('conversations').where({ id: conversationId, business_id: business.id }).first();
  const known = conv.customer_id && await db('customers').where({ id: conv.customer_id }).first('phone');
  // On Telegram the shop can always write back. The chat page may be closed by then.
  if (!given.phone && !known?.phone && channel === 'web_widget') return { ordered: false, reason: 'Ask for a phone number first: without it the shop cannot reach them.' };
  try {
    const lines = await readItems(business, args.items);
    if (given.phone) await storePhone(business.id, conversationId, { phone: given.phone, name, interest: lines.map((l) => `${l.quantity} × ${l.name}`).join(', ').slice(0, 500) });
    const { order, isNew, isChanged } = await placeOrder(business, conv, lines, {
      name, phone: given.phone, address: text(args.address, 500), note: text(args.note, 1000), area: text(args.area, 100),
    }, { replace: true });
    if (isNew || isChanged) {
      later(() => alertOrder(business, order, { intro: isChanged ? 'The customer has changed this order:' : null }).catch((err) => console.error('Owner alert error:', err.message)));
    }
    onOrder(order);
    return { ordered: true, order: describeOrder(order, business), note: 'The shop has been told and will confirm it in this chat. Repeat the products, the total and the address in one or two sentences, and say that the shop still has to confirm it. Do not call request_handoff for it.' };
  } catch (err) {
    if (err instanceof UserError) return { ordered: false, reason: err.message };
    throw err;
  }
}

async function cancelOrder({ business, conversationId }, args) {
  const order = (await ordersIn(conversationId)).find((o) => o.number === Number(args.number));
  if (!order) return { cancelled: false, reason: 'This customer has no order with this number.' };
  if (order.status !== 'new') return { cancelled: false, reason: `${describeOrder(order, business)} Only the shop can cancel it now: use request_handoff.` };
  const { order: cancelled } = await changeOrder(business, order.id, 'cancel', { silent: true });
  later(() => alertOrder(business, cancelled, { intro: 'The customer does not want this order any more:' }).catch((err) => console.error('Owner alert error:', err.message)));
  return { cancelled: true };
}

const string = (description) => ({ type: 'string', description });
const ACTIONS = {
  find_product: {
    run: findProduct,
    description: 'Searches the full product list for names, prices and availability. Use it when the customer asks about something that is not in the list above.',
    parameters: { type: 'object', properties: { query: string('What to look for, in the language of the product list, such as "shoes" when the customer writes ጫማ or chama') }, required: ['query'] },
  },
  save_contact: {
    run: saveContact,
    description: 'Saves the phone number a customer has written, so that the shop can call them. Only for a number that is in the customer\'s own messages.',
    parameters: {
      type: 'object',
      properties: { phone: string('The number as the customer wrote it'), name: string('Their name, if they gave it'), interest: string('What they want, in a few words') },
      required: ['phone'],
    },
  },
  create_order: {
    run: createOrder,
    description: 'Passes an order on to the shop, which then confirms it. Use it as soon as the customer clearly wants to buy and you know what, how many and (if they have one to give) their phone number. Always send the whole order: if there is already one that the shop has not confirmed, this takes its place. A question about a price or about stock is not an order.',
    parameters: {
      type: 'object',
      properties: {
        items: {
          type: 'array', description: 'Everything they want',
          items: {
            type: 'object',
            properties: {
              product: string('The exact name from the product list'), option: string('The exact option from the list, such as a size, if the product has options'),
              quantity: { type: 'integer', description: 'How many. 1 if they want one.' },
            },
            required: ['product', 'quantity'],
          },
        },
        phone: string('Their phone number as they wrote it'), name: string('Their name, if they gave it'),
        address: string('Where to deliver it, in their words'), area: string('The exact delivery area from the shop\'s list, when the customer\'s place is in it. Send it every time you know it. Send "none" when they pick it up or their place is in no area of the list: the shop then sets the price.'), note: string('Anything else the shop has to know, in a few words'),
      },
      required: ['items'],
    },
  },
  cancel_order: {
    run: cancelOrder,
    description: 'Cancels an order that the shop has not confirmed yet, when the customer clearly says that they do not want it any more.',
    parameters: { type: 'object', properties: { number: { type: 'integer', description: 'The number of the order' } }, required: ['number'] },
  },
  request_handoff: {
    run: requestHandoff,
    description: 'Tells the shop that this customer needs a person. Use it when the customer asks for a person, complains, has a problem with a payment, or needs something that only the shop can decide. Call it at once, before you answer: do not ask the customer whether you should, and do not say that the shop will help without calling it. A question about a price, total, size, delivery or opening hours is not a reason, and neither is a product that the shop does not have.',
    parameters: { type: 'object', properties: { reason: string('What the customer needs, in one short sentence in English') }, required: ['reason'] },
  },
};

/**
 * The actions possible in this conversation, or null when there are none.
 * `asked` is everything the customer has written. With
 * `canOrder` it can order; `onOrder` then gets the order.
 */
export function actionsFor({ business, products, conversationId, channel, asked, question, draftsOnly, canOrder, onOrder }) {
  const names = [];
  if (products.length > MAX_LISTED_PRODUCTS) names.push('find_product');
  if (business.ai_can_capture_leads) names.push('save_contact');
  if (canOrder) names.push('create_order', 'cancel_order');
  if (!draftsOnly) names.push('request_handoff'); // with drafts, a person reads every message anyway
  if (!names.length) return null;

  return {
    declarations: names.map((name) => ({ name, description: ACTIONS[name].description, parameters: ACTIONS[name].parameters })),
    /** What the AI is told. An action that fails must not stop the answer. */
    async run(name, args) {
      if (!names.includes(name)) return { error: 'There is no such function.' };
      try {
        const { alert, always = false, ...result } = await ACTIONS[name].run({ business, products, conversationId, channel, asked, onOrder }, args || {});
        if (alert) {
          later(() => alertWaiting(business, conversationId, { question, reason: alert, always }).catch((err) => console.error('Owner alert error:', err.message)));
        }
        return result;
      } catch (err) {
        reportProblem(`AI action ${name}`, err);
        return { error: 'This did not work. Do not say that it did.' };
      }
    },
  };
}
