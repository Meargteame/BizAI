import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from '../db/connection.js';
import config from '../config.js';
import { sendMail } from './mail.js';

const VALID_FOR_MS = 60 * 60 * 1000;
const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');

/** Emails a reset link if an account has this address. */
async function sendResetLink(email) {
  const user = await db('users').where({ email }).first('id', 'name', 'email');
  if (!user) return;

  const token = crypto.randomBytes(32).toString('hex');
  await db('password_resets').where('expires_at', '<', new Date()).del();
  await db('password_resets').insert({ token_hash: hashOf(token), user_id: user.id, expires_at: new Date(Date.now() + VALID_FOR_MS) });

  // The address comes from the configuration, never from the request, which an attacker controls.
  // After the "#", the token stays out of server logs.
  const link = `${config.appUrl}/reset-password#${token}`;
  await sendMail({
    to: user.email,
    subject: 'Reset your Sellumi password',
    text: `Hello ${user.name},\n\nOpen this link to choose a new password:\n${link}\n\nIt works once, for one hour. If you did not ask for this, ignore this email. Your password stays the same.\n\nSellumi`,
  });
}

/** Returns false when the link is unknown, used or too old. */
async function resetPassword(token, password) {
  return db.transaction(async (trx) => {
    // Deleting the row claims it, so a link cannot be used twice, even at the same time
    const [reset] = await trx('password_resets').where({ token_hash: hashOf(token) }).del().returning(['user_id', 'expires_at']);
    if (!reset || reset.expires_at <= new Date()) return false;

    const now = new Date();
    await trx('users').where({ id: reset.user_id }).update({
      password_hash: await bcrypt.hash(password, 12), sessions_valid_from: now, updated_at: now,
    });
    // Whoever got in earlier may have added their own Google or Telegram account
    await trx('user_identities').where({ user_id: reset.user_id }).del();
    await trx('password_resets').where({ user_id: reset.user_id }).del();
    return true;
  });
}

export { sendResetLink, resetPassword };
