import { fail, ok, route } from '#server/http.js';
import { publicLimit } from '#server/lib/publicApi.js';
import * as telegram from '#server/services/telegram.js';
import { normalizePhone } from '#server/services/contacts.js';
import { order, orderFromForm, readInitData } from '#server/services/telegramShop.js';
import { findBusinessByUsername } from '#server/services/usernames.js';

const line = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) || null : null);

/**
 * An order from the shop's form, inside Telegram or in a browser. Without
 * `items`, as pages opened before an update still send it, the bot only starts
 * a chat about the product.
 */
export const POST = route(publicLimit, async (req) => {
  const business = await findBusinessByUsername(req.params.slug);
  if (!business) return fail(404, 'Shop not found');
  const { items, init_data, product_id } = req.body;
  const details = { name: line(req.body.name, 255), phone: normalizePhone(req.body.phone), address: line(req.body.address, 500), note: line(req.body.note, 1000), area: line(req.body.area, 100) };
  if (items !== undefined) {
    if (!business.takes_orders) return fail(409, 'This shop takes no orders here. Please ask in the chat.');
    if (!details.phone) return fail(422, 'Please write your full phone number, such as 0911 22 33 44.');
    if (!init_data) {
      if (!details.name) return fail(422, 'Please write your name.');
      return ok(await orderFromForm(business, null, items, details, req.body.conversation_id), 201);
    }
  }
  const token = await telegram.tokenFor(business.id);
  if (!token) return fail(409, 'This shop cannot be reached on Telegram right now.');
  const person = readInitData(init_data, token);
  if (!person) return fail(403, 'Please close this window and open the shop again from the chat.');
  if (items !== undefined) return ok(await orderFromForm(business, person, items, details), 201);
  const result = await order(business, person, product_id);
  return result ? ok(result) : fail(404, 'This product is not available any more.');
}, 'This did not work. Please try again.');
