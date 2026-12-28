import { fail } from './http.js';

// Counts are kept in memory, per server. On globalThis, because Next.js can
// load this file more than once and each copy would count from zero.
const groups = globalThis.__bizaiRateLimits ??= new Map();

/** Forgets finished time windows, so the list cannot grow forever. */
function clean(counts, now) {
  for (const [key, entry] of counts) if (entry.resetAt <= now) counts.delete(key);
}

/**
 * Step: at most `max` requests per `windowMs` for each `key(req)`. Limits with
 * the same name count together. With `failuresOnly`, successes do not count.
 */
export function rateLimit({ name, windowMs, max, key = (req) => req.ip, failuresOnly = false, message }) {
  if (!groups.has(name)) groups.set(name, { counts: new Map(), cleanAt: 0 });
  const group = groups.get(name);

  return (req) => {
    const now = Date.now();
    if (now >= group.cleanAt) {
      clean(group.counts, now);
      group.cleanAt = now + windowMs;
    }
    const id = key(req);
    let entry = group.counts.get(id);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      group.counts.set(id, entry);
    }
    entry.count++;
    if (failuresOnly) req.finished.push((response) => { if (response.status < 400) entry.count--; });
    if (entry.count <= max) return null;

    const response = fail(429, message);
    response.headers.set('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
    return response;
  };
}
