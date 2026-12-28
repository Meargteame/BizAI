import db from '#server/db/connection.js';
import { signedIn } from '#server/auth.js';
import { ok, route } from '#server/http.js';

export const GET = route(signedIn, async (req) => {
  const membership = await db('business_members').where({ user_id: req.userId }).first();
  let business = null;
  if (membership) {
    business = await db('businesses').where({ id: membership.business_id }).first();
  }

  return ok({
    user: { id: req.user.id, name: req.user.name, email: req.user.email, created_at: req.user.created_at },
    business: business || null,
    hasBusiness: !!business,
  });
});
