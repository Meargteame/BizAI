import { member, ownerOnly } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { removeAccount, setApproved } from '#server/services/telegramAccounts.js';

/**
 * Allow or stop answering in a person's own Telegram account. Telegram's terms
 * ask for clear permission before private chats go to another company, so
 * allowing needs `consent` as well.
 */
export const PUT = route(member, ownerOnly, async (req) => {
  const { approved, consent } = req.body;
  if (typeof approved !== 'boolean') return fail(422, '"approved" must be true or false');
  if (approved && consent !== true) return fail(422, 'Please agree to how the chats are used first.');
  if (!(await setApproved(req.businessId, req.params.id, approved))) return fail(404, 'Telegram account not found');
  return ok({ approved });
});

// Forget the account, so that it can join another shop. Its chats stay.
export const DELETE = route(member, ownerOnly, async (req) => {
  if (!isUuid(req.params.id) || !(await removeAccount(req.businessId, req.params.id))) return fail(404, 'Telegram account not found');
  return ok({});
});
