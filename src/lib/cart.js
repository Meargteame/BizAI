/** The order a customer is putting together in a shop window. A line is { product_id, option_id, quantity }. */

export const MAX_QUANTITY = 99;
const sameLine = (a, b) => a.product_id === b.product_id && a.option_id === b.option_id;

/** Adds to a line that is there already. */
export function addLine(cart, line) {
  const at = cart.findIndex((l) => sameLine(l, line));
  if (at < 0) return [...cart, line];
  return setQuantity(cart, line, cart[at].quantity + line.quantity);
}

/** 0 removes the line. */
export function setQuantity(cart, line, quantity) {
  const next = Math.min(MAX_QUANTITY, quantity);
  return cart.flatMap((l) => (sameLine(l, line) ? (next > 0 ? [{ ...l, quantity: next }] : []) : [l]));
}

/** The lines with what the shop has now. Whatever is no longer sold is left out. */
export function fillCart(cart, products) {
  return cart.flatMap((line) => {
    const product = products.find((p) => p.id === line.product_id);
    if (!product) return [];
    const options = product.options || [];
    const option = options.find((o) => o.id === line.option_id) || null;
    if (options.length ? !option?.is_available : line.option_id) return [];
    const price = option?.price ?? product.price;
    const left = (option || product).left ?? MAX_QUANTITY;
    return [{ ...line, quantity: Math.min(line.quantity, left), left, name: product.name, option: option?.name || null, currency: product.currency || 'ETB', price: price === null || price === undefined || price === '' ? null : Number(price) }];
  });
}

/** { price, currency }. The price is null when one of them has none or the currencies differ. */
export function totalOf(lines) {
  const currency = lines[0]?.currency || 'ETB';
  const isKnown = lines.every((l) => l.price !== null && l.currency === currency);
  return { currency, price: isKnown ? lines.reduce((sum, l) => sum + Math.round(l.price * 100) * l.quantity, 0) / 100 : null };
}
