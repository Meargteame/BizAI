/** What a shop asks for delivery, by area. The price of an order's delivery always comes from this list, never from the customer or the AI. */
import { UserError } from '../http.js';
import { sameName } from './productImport.js';

const MAX_AREAS = 40;
const MAX_NAME = 100;
const MAX_PRICE = 999_999;

/** Checks what the owner entered. Rows left empty are left out. */
export function readAreas(areas) {
  if (!Array.isArray(areas)) throw new UserError(422, 'Check the delivery areas.');
  const read = areas.filter((a) => String(a?.name ?? '').trim() || String(a?.price ?? '') !== '').map((a) => {
    const name = String(a?.name ?? '').replace(/\s+/g, ' ').trim();
    if (!name || name.length > MAX_NAME) throw new UserError(422, `Every delivery area needs a name of at most ${MAX_NAME} characters.`);
    const price = String(a.price ?? '') === '' ? NaN : Number(a.price);
    if (!(price >= 0 && price <= MAX_PRICE)) throw new UserError(422, `Write the delivery price for ${name}, or 0 when it is free.`);
    return { name, price: Math.round(price * 100) / 100 };
  });
  if (read.length > MAX_AREAS) throw new UserError(422, `At most ${MAX_AREAS} delivery areas fit.`);
  const twice = read.find((a, i) => read.some((b, j) => j > i && sameName(a.name, b.name)));
  if (twice) throw new UserError(422, `"${twice.name}" is there twice.`);
  return read;
}

/** The shop's area of that name, or null when no name is given. */
export function areaNamed(business, name) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const areas = business.delivery_areas || [];
  const area = areas.find((a) => sameName(a.name, name));
  if (!area) {
    throw new UserError(422, areas.length
      ? `There is no delivery area "${name.trim().slice(0, MAX_NAME)}". The areas are: ${areas.map((a) => a.name).join(', ')}.`
      : 'This shop has no list of delivery areas.');
  }
  return area;
}

/** "Delivery to Bole: 150 ETB", one line for each. */
export const areaLines = (business) => (business.delivery_areas || [])
  .map((a) => `Delivery to ${a.name}: ${a.price} ${business.currency || 'ETB'}`);
