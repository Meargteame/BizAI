/** A business's username: the last part of its chat page's address, stored as businesses.slug. */
import crypto from 'node:crypto';
import db from '../db/connection.js';
import { UserError } from '../http.js';

const MAX = 30;
const FORMAT = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/;
const RESERVED = new Set(['bizai', 'sellumi', 'sellumiai', 'sellumi-ai', 'admin', 'administrator', 'support', 'help', 'official', 'security', 'billing', 'preview-coffee']);

/** The business a username leads to, also one it had before. Customers do not find a shop that was paused, see shopStatus.js. */
export async function findBusinessByUsername(username) {
  const name = String(username).toLowerCase();
  const business = await db('businesses').where({ slug: name }).first()
    || await db('businesses').whereIn('id', db('old_usernames').where({ username: name }).select('business_id')).first();
  return business?.paused_at ? undefined : business;
}

/** One change at a time, so that two shops cannot take the same name. */
const lock = (trx) => trx.raw("select pg_advisory_xact_lock(hashtext('usernames'))");

const isTaken = async (trx, username, businessId = null) => RESERVED.has(username)
  || !!(await trx('businesses').where({ slug: username }).modify((q) => businessId && q.whereNot({ id: businessId })).first('id'))
  || !!(await trx('old_usernames').where({ username }).modify((q) => businessId && q.whereNot({ business_id: businessId })).first('username'));

/** A free username made from the shop's name. Call it in the transaction that saves it. */
export async function chooseUsername(trx, shopName) {
  await lock(trx);
  const base = shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, MAX - 7).replace(/^-+|-+$/g, '');
  if (base.length >= 3 && !(await isTaken(trx, base))) return base;
  for (;;) {
    const username = `${base || 'shop'}-${crypto.randomBytes(3).toString('hex')}`;
    if (!(await isTaken(trx, username))) return username;
  }
}

export async function changeUsername(businessId, wanted) {
  const username = typeof wanted === 'string' ? wanted.trim().replace(/^@/, '').toLowerCase() : '';
  if (username.length < 3 || username.length > MAX) throw new UserError(422, `A username has 3 to ${MAX} characters.`);
  if (!FORMAT.test(username)) throw new UserError(422, 'Use only English letters, numbers and hyphens, and start and end with a letter or number.');

  return db.transaction(async (trx) => {
    await lock(trx);
    const row = () => trx('businesses').where({ id: businessId });
    const { slug: current } = await row().first('slug');
    if (username === current) return current;
    if (await isTaken(trx, username, businessId)) throw new UserError(409, 'This username is taken. Try another one.');
    await trx('old_usernames').where({ username }).del(); // taking back an earlier one
    await trx('old_usernames').insert({ username: current, business_id: businessId });
    await row().update({ slug: username, updated_at: new Date() });
    return username;
  });
}
