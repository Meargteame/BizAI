/** People who help in a shop. They see its chats and orders, but the shop stays the owner's. */
import crypto from 'node:crypto';
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';

const INVITE_DAYS = 3;
const MAX_MEMBERS = 10;
const hash = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');

export const listMembers = (businessId) => db('business_members as m').join('users as u', 'u.id', 'm.user_id').where({ 'm.business_id': businessId })
  .orderBy('m.created_at').select('u.id', 'u.name', 'u.email', 'm.role', 'm.created_at');

/** A link for one person. Only its hash is kept. */
export async function invite(businessId) {
  const { count } = await db('business_members').where({ business_id: businessId }).count('id as count').first();
  if (Number(count) >= MAX_MEMBERS) throw new UserError(409, `A shop has at most ${MAX_MEMBERS} people.`);
  const code = crypto.randomBytes(24).toString('base64url');
  await db('team_invites').where('expires_at', '<', new Date()).del();
  await db('team_invites').insert({ business_id: businessId, code_hash: hash(code), expires_at: db.raw('now() + make_interval(days => ?)', [INVITE_DAYS]) });
  return { url: `${config.appUrl}/join?code=${code}`, days: INVITE_DAYS };
}

const findInvite = (trx, code) => trx('team_invites as i').join('businesses as b', 'b.id', 'i.business_id')
  .where({ 'i.code_hash': hash(code) }).where('i.expires_at', '>', trx.fn.now()).first('i.id', 'i.business_id', 'b.name');
const DEAD = 'This invitation does not work any more. Ask for a new one.';

export async function inviteName(code) {
  const found = await findInvite(db, code);
  if (!found) throw new UserError(404, DEAD);
  return found.name;
}

/** Works once. */
export async function join(userId, code) {
  return db.transaction(async (trx) => {
    await trx('users').where({ id: userId }).forUpdate().first('id');
    const found = await findInvite(trx, code);
    if (!found) throw new UserError(404, DEAD);
    const mine = await trx('business_members').where({ user_id: userId }).first('business_id');
    if (mine) throw new UserError(409, mine.business_id === found.business_id ? 'You are in this shop already.' : 'You already have a shop here. Use another account to help in this one.');
    if (!await trx('team_invites').where({ id: found.id }).del()) throw new UserError(404, DEAD); // someone was faster
    await trx('business_members').insert({ business_id: found.business_id, user_id: userId, role: 'helper' });
    return found.name;
  });
}

/** The owner takes a helper out, or a helper leaves. */
export async function removeMember(businessId, userId) {
  if (!await db('business_members').where({ business_id: businessId, user_id: userId, role: 'helper' }).del()) throw new UserError(404, 'This person is not a helper here.');
}
