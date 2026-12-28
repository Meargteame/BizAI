import { fail, route } from '#server/http.js';

/** Any address under /api that has no route of its own. */
const notFound = route((req) => fail(404, `API route not found: ${req.request.method} ${new URL(req.request.url).pathname}`));

export { notFound as DELETE, notFound as GET, notFound as PATCH, notFound as POST, notFound as PUT };
