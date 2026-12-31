import crypto from 'node:crypto';
import config from './config.js';
import db from './db/connection.js';
import { fail } from './http.js';
import { later } from './lib/later.js';

const hash = (value) => crypto.createHmac('sha256', config.jwtSecret).update(String(value)).digest('hex');

/** One statement, so that requests arriving together are all counted. */
async function countOne(name, key, windowMs) {
  const { rows: [entry] } = await db.raw(
    `insert into rate_limits as r (name, key, count, reset_at) values (:name, :key, 1, now() + make_interval(secs => :seconds))
     on conflict (name, key) do update set
       count = case when r.reset_at <= now() then 1 else r.count + 1 end,
       reset_at = case when r.reset_at <= now() then excluded.reset_at else r.reset_at end
     returning count, reset_at, cast(ceil(extract(epoch from reset_at - now())) as int) as seconds_left`,
    { name, key, seconds: windowMs / 1000 },
  );
  return entry;
}

const uncountOne = (name, key) => db('rate_limits').where({ name, key }).where('count', '>', 0).decrement('count', 1);

/** Now and then, forgets finished time windows, so the table cannot grow forever. */
const CLEAN_ONCE_IN = 200;
function cleanSometimes() {
  if (crypto.randomInt(CLEAN_ONCE_IN) !== 0) return;
  later(() => db('rate_limits').where('reset_at', '<', db.fn.now()).del()
    .catch((err) => console.error('Rate limit cleaning error:', err.message)));
}

/**
 * Step: at most `max` requests per `windowMs` for each `key(req)`. Limits with
 * the same name count together, on every copy of the app. With `failuresOnly`,
 * successes do not count.
 */
export function rateLimit({ name, windowMs, max, key = (req) => req.ip, failuresOnly = false, message }) {
  return async (req) => {
    const id = hash(key(req));
    const entry = await countOne(name, id, windowMs);
    cleanSometimes();
    if (failuresOnly) req.finished.push((response) => (response.status < 400 ? uncountOne(name, id) : null));
    if (entry.count <= max) return null;

    const response = fail(429, message);
    response.headers.set('Retry-After', Math.max(1, entry.seconds_left));
    return response;
  };
}
