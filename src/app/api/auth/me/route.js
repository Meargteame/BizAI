import db from '#server/db/connection.js';
import { signedIn } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { isAdmin } from '#server/services/platformAdmin.js';
import { forOwner } from '#server/services/shopStatus.js';

export const GET = route(signedIn, async (req) => {
  const membership = await db('business_members').where({ user_id: req.userId }).first();
  let business = null;
  if (membership) {
    business = await db('businesses').where({ id: membership.business_id }).first();
  }

  const identities = await db('user_identities').where({ user_id: req.userId }).orderBy('provider').select('provider', 'label');

  return ok({
    user: { id: req.user.id, name: req.user.name, email: req.user.email, created_at: req.user.created_at, has_password: !!req.user.password_hash, tour_seen: !!req.user.tour_seen_at, identities, role: membership?.role || null, is_admin: await isAdmin(req.userId) },
    business: business ? forOwner(business) : null,
    hasBusiness: !!business,
  });
});
