import { fail, ok, route } from '#server/http.js';
import { publicLimit } from '#server/lib/publicApi.js';
import * as telegram from '#server/services/telegram.js';
import { ask, readInitData } from '#server/services/telegramShop.js';
import { findBusinessByUsername } from '#server/services/usernames.js';

/** "Ask a question" about a product in the shop inside Telegram: the bot goes on in the chat. */
export const POST = route(publicLimit, async (req) => {
  const business = await findBusinessByUsername(req.params.slug);
  if (!business) return fail(404, 'Shop not found');
  const token = await telegram.tokenFor(business.id);
  if (!token) return fail(409, 'This shop cannot be reached on Telegram right now.');
  const person = readInitData(req.body.init_data, token);
  if (!person) return fail(403, 'Please close this window and open the shop again from the chat.');
  const result = await ask(business, person, req.body.product_id);
  return result ? ok(result) : fail(404, 'This product is not available any more.');
}, 'This did not work. Please try again.');
