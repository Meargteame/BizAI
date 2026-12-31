import bcrypt from 'bcryptjs';
import db from '#server/db/connection.js';
import { signedIn } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import * as check from '#server/validate.js';

export const PUT = route(signedIn, check.fields({
  name: check.optional(check.text({ min: 2, max: 100 }, 'Name must be between 2 and 100 characters')),
  email: check.optional(check.email),
  newPassword: check.optional(check.password('New password', 8)),
}), async (req) => {
  const { name, email, currentPassword, newPassword } = req.body;
  const updates = {};

  if (name) updates.name = name.trim();
  if (email) {
    const existing = await db('users').where({ email: email.toLowerCase() }).whereNot({ id: req.userId }).first();
    if (existing) {
      return fail(409, 'Email already in use');
    }
    updates.email = email.toLowerCase().trim();
  }

  if (newPassword && !req.user.password_hash) {
    updates.password_hash = await bcrypt.hash(newPassword, 12); // signed up with Google or Telegram
  } else if (newPassword) {
    if (!currentPassword) {
      return fail(422, 'Current password is required to change password');
    }
    const valid = await bcrypt.compare(currentPassword, req.user.password_hash);
    if (!valid) {
      return fail(401, 'Current password is incorrect');
    }
    updates.password_hash = await bcrypt.hash(newPassword, 12);
  }

  if (Object.keys(updates).length > 0) {
    updates.updated_at = new Date();
    await db('users').where({ id: req.userId }).update(updates);
  }

  const user = await db('users').where({ id: req.userId }).first();
  return ok({ id: user.id, name: user.name, email: user.email });
});
