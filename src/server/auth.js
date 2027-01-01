import jwt from 'jsonwebtoken';
import config from './config.js';
import db from './db/connection.js';
import { fail } from './http.js';
import { isUuid } from './lib/tenant.js';
import { isAdmin } from './services/platformAdmin.js';

export const createToken = (userId) => jwt.sign({ userId }, config.jwtSecret, { expiresIn: `${config.jwtExpirationHours}h` });

/**
 * May something this person was given at `issuedAt` (the iat of a signed token
 * or cookie) still be used? A password reset ends all that is older than it.
 */
export const isCurrent = (user, issuedAt) => !!user
  && !(user.sessions_valid_from && issuedAt < Math.floor(user.sessions_valid_from / 1000));

/** Step: only signed-in people. Adds req.user and req.userId. */
export async function signedIn(req) {
  const header = req.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return fail(401, 'Authentication required');

  let decoded;
  try {
    decoded = jwt.verify(header.split(' ')[1], config.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    return fail(401, err.name === 'TokenExpiredError' ? 'Token expired' : 'Invalid token');
  }

  const user = await db('users').where({ id: decoded.userId }).first();
  if (!user) return fail(401, 'User not found');
  if (!isCurrent(user, decoded.iat)) return fail(401, 'Please sign in again');

  req.user = user;
  req.userId = user.id;
  return null;
}

/** Step after signedIn: adds req.business, req.businessId and req.memberRole. */
async function withBusiness(req) {
  const membership = await db('business_members').where({ user_id: req.userId }).first();
  if (!membership) return fail(404, 'No business found. Please complete onboarding.');

  const business = await db('businesses').where({ id: membership.business_id }).first();
  if (!business) return fail(404, 'Business not found');

  req.business = business;
  req.businessId = business.id;
  req.memberRole = membership.role;
  return null;
}

/** Step: a malformed ID in the address is a 404, not a database error. */
export const withValidId = ({ params }) => (params.id !== undefined && !isUuid(params.id) ? fail(404, 'Not found') : null);

/** Steps: only signed-in people who have a business. */
export const member = [signedIn, withBusiness, withValidId];

/** Step after signedIn: only people who run the platform. Everybody else gets the answer for a page that does not exist. */
export const adminOnly = async (req) => (await isAdmin(req.userId) ? null : fail(404, 'Not found'));

/** Step after member: only the owner of the business. */
export const ownerOnly = (req) => (req.memberRole === 'owner' ? null : fail(403, 'Only the business owner can do this'));
