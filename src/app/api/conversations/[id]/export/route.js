import { member, ownerOnly } from '#server/auth.js';
import { fail, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { customerCopy } from '#server/services/exports.js';

/** Everything saved about the customer of this chat, for when they ask for it. */
export const GET = route(member, ownerOnly, async (req) => {
  const text = isUuid(req.params.id) && await customerCopy(req.business, req.params.id);
  if (!text) return fail(404, 'Conversation not found');
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': 'attachment; filename="customer.txt"' } });
}, 'The copy could not be made. Please try again.');
