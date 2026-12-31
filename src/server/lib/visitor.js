/** Who an AI reply is for, so that one person cannot use up a shop's budget. */
import crypto from 'node:crypto';
import net from 'node:net';
import config from '../config.js';

/**
 * The part of an address that identifies one connection. A home or phone gets
 * a whole IPv6 /64 and can switch freely inside it, so only the /64 counts.
 */
function networkOf(ip) {
  const address = String(ip || '')
    .replace(/^\[(.+)\](:\d+)?$/, '$1') // some proxies add a port, which changes on every connection
    .replace(/^::ffff:(?=\d+\.)/i, '')
    .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1')
    .replace(/%.*$/, '');
  if (!net.isIP(address)) return 'unknown'; // unreadable addresses share one limit
  if (net.isIPv4(address)) return address;
  const [head, tail] = address.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : [];
    const length = end.length + (end.at(-1)?.includes('.') ? 1 : 0); // embedded IPv4 is two groups
    groups.push(...Array(Math.max(0, 8 - groups.length - length)).fill('0'), ...end);
  }
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

/** A keyed hash: enough to recognise a visitor, without storing who they are. */
function visitorKey(businessId, source, id) {
  return crypto.createHmac('sha256', config.jwtSecret).update(`visitor:${businessId}:${source}:${id}`).digest('hex');
}

const webVisitor = (req, businessId) => visitorKey(businessId, 'web', networkOf(req.ip));
const telegramVisitor = (userId, businessId) => visitorKey(businessId, 'telegram', userId);
const whatsappVisitor = (phone, businessId) => visitorKey(businessId, 'whatsapp', phone);

export { networkOf, webVisitor, telegramVisitor, whatsappVisitor };
