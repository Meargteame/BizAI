/**
 * Serves the route files in src/app/api like Next.js does, but without a
 * build, so the API tests are quick and always run the current code. The
 * tests in e2e/ and `BIZAI_TEST_SERVER=next` use the real Next.js server.
 */
import fs from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const APP = path.join(import.meta.dirname, '..', '..', 'src', 'app');

/** How a folder name matches part of an address; exact names win over [params]. */
const rank = (part) => (part.startsWith('[...') ? 2 : part.startsWith('[') ? 1 : 0);

async function loadRoutes() {
  const files = fs.readdirSync(path.join(APP, 'api'), { recursive: true }).filter((f) => path.basename(f) === 'route.js');
  const routes = await Promise.all(files.map(async (file) => ({
    parts: ['api', ...path.dirname(file).split(path.sep).filter((p) => p !== '.')],
    handlers: await import(pathToFileURL(path.join(APP, 'api', file))),
  })));
  return routes.sort((a, b) => a.parts.map(rank).join('').localeCompare(b.parts.map(rank).join('')));
}

function match(parts, address) {
  const params = {};
  for (const [i, part] of parts.entries()) {
    if (part.startsWith('[...')) return address.length > i ? { ...params, [part.slice(4, -1)]: address.slice(i) } : null;
    if (i >= address.length) return null;
    if (part.startsWith('[')) params[part.slice(1, -1)] = address[i];
    else if (part !== address[i]) return null;
  }
  return parts.length === address.length ? params : null;
}

export async function startRoutes() {
  const routes = await loadRoutes();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const address = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    let found = null;
    for (const { parts, handlers } of routes) {
      const params = match(parts, address);
      if (params) { found = { params, handler: handlers[req.method] }; break; }
    }
    if (!found?.handler) { res.writeHead(found ? 405 : 404).end(); return; }

    const headers = new Headers(Object.entries(req.headers).map(([k, v]) => [k, String(v)]));
    headers.set('x-forwarded-for', [headers.get('x-forwarded-for'), req.socket.remoteAddress].filter(Boolean).join(', ')); // like server.js
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const request = new Request(url, { method: req.method, headers, ...(hasBody && { body: Readable.toWeb(req), duplex: 'half' }) });
    const response = await found.handler(request, { params: Promise.resolve(found.params) });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    closeNow: () => server.closeAllConnections(),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
