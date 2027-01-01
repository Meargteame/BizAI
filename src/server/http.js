/** What every API route shares: reading the request, answering, and errors. */

import { reportProblem } from './lib/alerts.js';
import { clientAddress } from './lib/clientAddress.js';

const MAX_BODY_BYTES = 4 * 1024 * 1024; // Vercel refuses more than 4.5 MB itself

export const ok = (data, status = 200) => Response.json({ success: true, data }, { status });
export const fail = (status, error, extra = {}) => Response.json({ success: false, error, ...extra }, { status });
export const empty = (status) => new Response(null, { status });

/** An error whose message is meant for the person using the app. */
export class UserError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra; // more for the screen that asked
  }
}

/** The address without IDs and shop names, so that equal problems look equal. */
const nameOf = (pathname) => pathname
  .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id')
  .replace(/^(\/api\/public\/\w+\/)[^/]+/, '$1:shop');

/** The raw bytes of the body, or null when there are too many. */
async function readBytes(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return null;
  const parts = [];
  let size = 0;
  for await (const part of request.body || []) {
    size += part.length;
    if (size > MAX_BODY_BYTES) return null; // the length above can be missing or wrong
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Fills in req.rawBody and req.body. Returns a response when the body is unusable. */
async function readBody(req) {
  req.rawBody = await readBytes(req.request);
  if (!req.rawBody) return fail(413, 'File or payload too large');
  if (!req.rawBody.length || !req.headers.get('content-type')?.includes('json')) return null;
  try {
    const body = JSON.parse(req.rawBody.toString('utf8'));
    if (body === null || typeof body !== 'object') throw new SyntaxError('Not an object');
    req.body = body;
    return null;
  } catch {
    return fail(400, 'The request is not valid JSON');
  }
}

/**
 * Builds a route handler from steps that run in order, such as `member` from
 * auth.js. Each gets the same `req`:
 *
 *   { request, headers, ip, params, query, body, rawBody }
 *
 * A step can add to it, and ends the request by returning a Response. The last
 * step is the handler itself. A final string replaces the message people see
 * when something unexpected goes wrong.
 */
export function route(...args) {
  const errorMessage = typeof args.at(-1) === 'string' ? args.pop() : 'Something went wrong';
  const steps = args.flat();

  return async function handle(request, context) {
    const url = new URL(request.url);
    const req = {
      request,
      headers: request.headers,
      ip: clientAddress(request.headers),
      params: (await context?.params) || {},
      query: Object.fromEntries(url.searchParams),
      body: {},
      rawBody: null,
      finished: [], // called with the response, before it is sent
    };
    const respond = async () => {
      if (!['GET', 'HEAD'].includes(request.method)) {
        const problem = await readBody(req);
        if (problem) return problem;
      }
      for (const step of steps) {
        const response = await step(req);
        if (response) return response;
      }
      throw new Error('No step answered the request');
    };

    let response;
    try {
      response = await respond();
    } catch (err) {
      if (err instanceof UserError) {
        response = fail(err.status, err.message, err.extra);
      } else {
        reportProblem(`${request.method} ${nameOf(url.pathname)}`, err);
        response = fail(500, errorMessage);
      }
    }
    if (!response.headers.has('Cache-Control')) response.headers.set('Cache-Control', 'no-store'); // answers are personal
    await Promise.all(req.finished.map((task) => task(response)))
      .catch((err) => reportProblem(`${request.method} ${nameOf(url.pathname)}`, err));
    return response;
  };
}
