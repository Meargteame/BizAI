import bcrypt from 'bcryptjs';
import db from '#server/db/connection.js';
import { signedIn } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { rateLimit } from '#server/rateLimit.js';
import * as telegram from '#server/services/telegram.js';

// Someone with a stolen session could try passwords here
const deleteLimit = rateLimit({
  name: 'delete-account',
  windowMs: 15 * 60 * 1000,
  max: 10,
  failuresOnly: true,
  key: (req) => req.userId,
  message: 'Too many failed attempts. Please try again in 15 minutes.',
});

/** Deletes the account and the shop it owns, with everything in it. */
export const DELETE = route(signedIn, deleteLimit, async (req) => {
  const { password, confirm } = req.body;
  // Never 401: the app takes that for an ended session and signs out
  if (req.user.password_hash) {
    if (typeof password !== 'string' || !password) return fail(422, 'Please enter your password');
    if (!(await bcrypt.compare(password, req.user.password_hash))) return fail(403, 'The password is not correct');
  } else if (confirm !== 'DELETE') {
    return fail(422, 'Please type DELETE to confirm');
  }

  const ownedBy = (query) => query('business_members').where({ user_id: req.userId, role: 'owner' });
  for (const businessId of await ownedBy(db).pluck('business_id')) {
    // Telegram being down must not stop this. A bot without a shop is ignored anyway.
    await telegram.disconnect(businessId).catch((err) => reportProblem('Disconnecting the bot of a deleted shop', err));
  }

  await db.transaction(async (trx) => {
    await trx('users').where({ id: req.userId }).forUpdate().first('id'); // no new shop can be added meanwhile
    // The database deletes everything else about a shop or person with these rows
    await trx('businesses').whereIn('id', ownedBy(trx).select('business_id')).del();
    await trx('users').where({ id: req.userId }).del();
  });
  return ok({});
}, 'Your account could not be deleted. Please try again.');
