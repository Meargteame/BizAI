/**
 * How many of a product are left, for shops that count them. A confirmed order
 * takes its products out, and cancelling it puts them back. At zero the product
 * becomes unavailable, which the shop window, the AI and the bot all respect.
 * A product with sizes or colours counts those instead of itself.
 */
import { UserError } from '../http.js';

const MAX_STOCK = 99_999;
const FEW = 5;

/** What the owner entered: undefined stays as it was, empty is not counted. */
export function readStock(value, name) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const stock = Number(value);
  if (!Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK) throw new UserError(422, `Check how many ${name || 'of this product'} you have.`);
  return stock;
}

/** For customers: the number only when there are few. A shop's whole stock is its own business. */
export const fewLeft = ({ stock, is_available }) => (is_available && stock > 0 && stock <= FEW ? stock : null);

const nameOf = (item) => `${item.name}${item.option ? ` (${item.option})` : ''}`;

/** The query for what is counted, or null when it was deleted. */
function counted(trx, businessId, item) {
  if (item.option_id) return trx('product_options').where({ id: item.option_id, business_id: businessId });
  return item.product_id && !item.option ? trx('products').where({ id: item.product_id, business_id: businessId }) : null;
}

/** Takes a confirmed order out of the stock. Resolves to the names of what is sold out now. Call it in the transaction that confirms the order, which fails when there are not enough. */
export async function takeStock(trx, businessId, order, items) {
  const soldOut = [];
  for (const item of items) {
    const row = await counted(trx, businessId, item)?.forUpdate().first('stock');
    if (!row || row.stock === null) continue;
    const left = row.stock - item.quantity;
    if (left < 0) throw new UserError(409, `Order #${order.number} needs ${item.quantity} × ${nameOf(item)}, but you have ${row.stock}. Change the order, or correct the number under Products.`);
    await counted(trx, businessId, item).update({ stock: left, ...(left === 0 && { is_available: false }) });
    await trx('order_items').where({ id: item.id }).update({ taken: item.quantity });
    if (left === 0) soldOut.push(nameOf(item));
  }
  return soldOut;
}

/** Puts a cancelled order back. What was sold out can be bought again. */
export async function returnStock(trx, businessId, items) {
  for (const item of items.filter((i) => i.taken > 0)) {
    await counted(trx, businessId, item)?.whereNotNull('stock')
      .update({ stock: trx.raw('stock + ?', [item.taken]), is_available: trx.raw('is_available or stock = 0') });
    await trx('order_items').where({ id: item.id }).update({ taken: 0 });
  }
}

/** Throws when a customer asks for more than there are. `lines` also have the `stock`. */
export function checkStock(lines) {
  const short = lines.find((l) => l.stock !== null && l.stock !== undefined && l.quantity > l.stock);
  if (!short) return;
  const few = fewLeft({ stock: short.stock, is_available: true });
  throw new UserError(409, few ? `Only ${few} left of ${nameOf(short)}.` : short.stock ? `There are not that many of ${nameOf(short)}. Please choose fewer.` : `${nameOf(short)} is sold out.`);
}
