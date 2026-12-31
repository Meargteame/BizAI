/**
 * What the AI can do while it answers a customer. The AI only asks for an
 * action; this code decides. Nothing here can change a price, promise
 * anything to the customer or touch another shop.
 */
import db from '../db/connection.js';
import { later } from '../lib/later.js';
import { reportProblem } from '../lib/alerts.js';
import { alertWaiting } from './ownerAlerts.js';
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
      ...(p.is_available && publicPicture(p.image_url) && { has_picture: true }),
      ...(p.description && { description: p.description }),
    })),
  };
}

/** One way of writing it, or null when it is not a full number: 0911 22 33 44 → +251911223344 */
export function normalizePhone(value) {
  const digits = text(value, 40).replace(/\D/g, '');
  if (/^0[79]\d{8}$/.test(digits)) return `+251${digits.slice(1)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0') ? `+${digits}` : null;
}

async function saveContact({ business, conversationId, asked }, args) {
  const phone = normalizePhone(args.phone);
  if (!phone) return { saved: false, reason: 'That is not a complete phone number. Ask the customer to check it.' };
  // The AI must not fill in a number that the customer never wrote.
  if (!asked.replace(/[\s().+-]/g, '').includes(phone.slice(-9))) return { saved: false, reason: 'The customer has not written this number.' };
  const name = text(args.name, 255);
  const interest = text(args.interest, 500);

  const isNewPhone = await db.transaction(async (trx) => {
    const conv = await trx('conversations').where({ id: conversationId, business_id: business.id }).forUpdate().first();
    let customer = conv.customer_id && await trx('customers').where({ id: conv.customer_id, business_id: business.id }).first();
    if (!customer) {
      // Never an existing customer with the same number: anybody can type one.
      [customer] = await trx('customers').insert({ business_id: business.id, name: name || 'Chat visitor', phone, notes: 'Left a phone number in a chat' }).returning('*');
    } else if (!customer.phone) {
      await trx('customers').where({ id: customer.id }).update({ phone, updated_at: new Date() });
    }
    let lead = await trx('leads').where({ business_id: business.id, customer_id: customer.id }).orderBy('created_at', 'desc').first('id', 'phone');
    const isNew = lead?.phone !== phone;
    if (lead) {
      await trx('leads').where({ id: lead.id }).update({ phone, updated_at: new Date(), ...(interest && { interest }) });
    } else {
      [lead] = await trx('leads').insert({
        business_id: business.id, customer_id: customer.id, name: name || customer.name, phone, status: 'new', source: conv.channel, interest: interest || null,
      }).returning('id');
      await trx('analytics_events').insert({
        business_id: business.id, event_type: 'lead_captured', event_data: JSON.stringify({ channel: conv.channel, lead_id: lead.id, customer_id: customer.id }),
      });
    }
    await trx('conversations').where({ id: conv.id }).update({ customer_id: customer.id, lead_id: lead.id });
    return isNew;
  });
  return { saved: true, phone, always: isNewPhone, alert: `saved their phone number: ${phone}` };
}

async function requestHandoff({ business, conversationId }, args) {
  const reason = text(args.reason, 300) || 'The customer asked for a person';
  await db('conversations').where({ id: conversationId, business_id: business.id })
    .update({ handoff_at: db.fn.now(), handoff_reason: reason });
  return { told_the_shop: true, note: 'The shop sees the request. Now answer everything the customer asked that you can, such as the price or the total, and say that the shop will answer the rest in this chat. Do not promise when.', alert: `passed this on to you: ${reason}` };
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
  request_handoff: {
    run: requestHandoff,
    description: 'Tells the shop that this customer needs a person. Use it when the customer asks for a person, wants to order or pay, complains, or needs something that only the shop can decide. Call it at once, before you answer: do not ask the customer whether you should, and do not say that the shop will help without calling it. A question about a price, total, size, delivery or opening hours is not a reason, and neither is a product that the shop does not have.',
    parameters: { type: 'object', properties: { reason: string('What the customer needs, in one short sentence in English') }, required: ['reason'] },
  },
};

/**
 * The actions possible in this conversation, or null when there are none.
 * `asked` is everything the customer has written.
 */
export function actionsFor({ business, products, conversationId, asked, question, draftsOnly }) {
  const names = [];
  if (products.length > MAX_LISTED_PRODUCTS) names.push('find_product');
  if (business.ai_can_capture_leads) names.push('save_contact');
  if (!draftsOnly) names.push('request_handoff'); // with drafts, a person reads every message anyway
  if (!names.length) return null;

  return {
    declarations: names.map((name) => ({ name, description: ACTIONS[name].description, parameters: ACTIONS[name].parameters })),
    /** What the AI is told. An action that fails must not stop the answer. */
    async run(name, args) {
      if (!names.includes(name)) return { error: 'There is no such function.' };
      try {
        const { alert, always = false, ...result } = await ACTIONS[name].run({ business, products, conversationId, asked }, args || {});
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
