/**
 * Signing in with Google or Telegram. Both use OpenID Connect: the browser goes
 * to the provider and comes back with a code, which this server exchanges for a
 * signed statement of who the person is.
 *
 * https://developers.google.com/identity/openid-connect/openid-connect
 * https://core.telegram.org/bots/telegram-login
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../config.js';
import db from '../db/connection.js';
import { sameSpelling } from '../validate.js';

const PROVIDERS = {
  google: {
    name: 'Google',
    ...config.googleLogin,
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    keys: 'https://www.googleapis.com/oauth2/v3/certs',
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    scope: 'openid email profile',
    usesNonce: true,
  },
  telegram: {
    name: 'Telegram',
    ...config.telegramLogin,
    authorize: 'https://oauth.telegram.org/auth',
    token: 'https://oauth.telegram.org/token',
    keys: 'https://oauth.telegram.org/.well-known/jwks.json',
    issuer: 'https://oauth.telegram.org',
    scope: 'openid profile',
  },
};

const TIMEOUT_MS = 10000;
const random = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('base64url');

/** Its own key, so that these short-lived cookies can never pass as a session. */
const cookieKey = () => crypto.createHmac('sha256', config.jwtSecret).update('sign-in cookies').digest();
export const seal = (data, seconds) => jwt.sign(data, cookieKey(), { expiresIn: seconds });
export function unseal(value) {
  try { return jwt.verify(value, cookieKey(), { algorithms: ['HS256'] }); } catch { return null; }
}

export const providerNames = Object.keys(PROVIDERS);
export const findProvider = (id) => {
  const provider = Object.hasOwn(PROVIDERS, id) ? PROVIDERS[id] : null;
  return provider?.clientId && provider.clientSecret ? provider : null;
};
const callbackUrl = (id) => `${config.appUrl}/api/auth/${id}/callback`;

/** Where to send the browser, and what to remember until it comes back. */
export function begin(id) {
  const provider = findProvider(id);
  const memory = { provider: id, state: random(), nonce: random(), verifier: random() };
  const url = new URL(provider.authorize);
  url.search = new URLSearchParams({
    client_id: provider.clientId, redirect_uri: callbackUrl(id), response_type: 'code', scope: provider.scope,
    state: memory.state, code_challenge: sha256(memory.verifier), code_challenge_method: 'S256',
    ...(provider.usesNonce && { nonce: memory.nonce, prompt: 'select_account' }),
  });
  return { url: url.toString(), memory };
}

const keyCache = new Map(); // provider's address → keys by ID

async function keyFor(provider, kid) {
  if (!keyCache.get(provider.keys)?.has(kid)) { // new, or the provider changed its keys
    const res = await fetch(provider.keys, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`keys: HTTP ${res.status}`);
    const { keys } = await res.json();
    keyCache.set(provider.keys, new Map(keys.filter((k) => k.kty === 'RSA').map((k) => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])));
  }
  const key = keyCache.get(provider.keys).get(kid);
  if (!key) throw new Error('signed with an unknown key');
  return key;
}

/** Exchanges the code. Resolves to { subject, name, email, label }, or throws. */
export async function finish(id, code, memory) {
  const provider = findProvider(id);
  const res = await fetch(provider.token, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${encodeURIComponent(provider.clientId)}:${encodeURIComponent(provider.clientSecret)}`).toString('base64')}`,
    },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: callbackUrl(id), client_id: provider.clientId, code_verifier: memory.verifier }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`token: HTTP ${res.status}`);
  const { id_token: idToken } = await res.json();

  const kid = jwt.decode(idToken, { complete: true })?.header.kid;
  const person = jwt.verify(idToken, await keyFor(provider, kid), { algorithms: ['RS256'], issuer: provider.issuer, audience: provider.clientId, clockTolerance: 60 });
  if (!person.sub || !person.exp) throw new Error('incomplete ID token');
  if (provider.usesNonce && person.nonce !== memory.nonce) throw new Error('wrong nonce');

  const address = person.email && [true, 'true'].includes(person.email_verified) ? person.email : null;
  const username = person.preferred_username && `@${person.preferred_username}`;
  const name = person.name || [person.given_name, person.family_name].filter(Boolean).join(' ') || username || address || provider.name;
  return { subject: String(person.sub), name: name.slice(0, 100), email: address && sameSpelling(address), label: (address || username || name).slice(0, 255) };
}

/** A problem to show to the person: signIn.problem in the address of the page. */
export class SignInProblem extends Error {}

/**
 * The account of this person; makes one the first time. An existing account
 * with the same email is never joined by itself: anybody could have signed up
 * with that email earlier, and would then share the account.
 */
export async function findOrCreateUser(provider, person) {
  return db.transaction(async (trx) => {
    await trx.raw('select pg_advisory_xact_lock(hashtext(?))', [`${provider}:${person.subject}`]); // two tabs at once
    const known = await trx('user_identities').where({ provider, subject: person.subject }).first();
    if (known) return known.user_id;
    if (person.email && await trx('users').where({ email: person.email }).first('id')) throw new SignInProblem('email-taken');
    const [user] = await trx('users').insert({ name: person.name, email: person.email }).returning('id');
    await trx('user_identities').insert({ user_id: user.id, provider, subject: person.subject, label: person.label });
    return user.id;
  });
}

/** Adds this way to sign in to an account that is already signed in. */
export async function connectTo(userId, provider, person) {
  const [added] = await db('user_identities').insert({ user_id: userId, provider, subject: person.subject, label: person.label })
    .onConflict().ignore().returning('id');
  if (added) return;
  const same = await db('user_identities').where({ user_id: userId, provider, subject: person.subject }).first('id');
  if (!same) throw new SignInProblem('used-elsewhere');
}

/** Resolves to false when it is the only way left to sign in. */
export async function disconnect(userId, provider) {
  return db.transaction(async (trx) => {
    const user = await trx('users').where({ id: userId }).forUpdate().first();
    const others = await trx('user_identities').where({ user_id: userId }).whereNot({ provider }).first('id');
    if (!others && !(user.password_hash && user.email)) return false;
    await trx('user_identities').where({ user_id: userId, provider }).del();
    return true;
  });
}

const secure = config.appUrl.startsWith('https:') ? '; Secure' : '';
export const cookie = (name, value, seconds) => `${name}=${value}; Path=/api/auth; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure}`;
export const readCookie = (headers, name) => (headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
