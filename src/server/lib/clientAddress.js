import config from '../config.js';

/**
 * The address a request came from. Each proxy adds the address it saw to the
 * end of X-Forwarded-For, and so does server.js. Anyone can put addresses at
 * the start, so only as many as there are trusted proxies are skipped.
 */
export function clientAddress(headers) {
  const chain = (headers.get('x-forwarded-for') || '').split(',').map((a) => a.trim()).filter(Boolean);
  return chain.at(-1 - Math.min(config.trustProxyHops, chain.length - 1)) || '';
}
