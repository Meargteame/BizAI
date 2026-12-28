/** Next.js calls this when a page fails on the server. API routes report their own errors. */
export async function onRequestError(err, request, context) {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || context.routeType === 'route') return;
  const { reportProblem } = await import('#server/lib/alerts.js');
  reportProblem(`${request.method} ${context.routePath}`, err);
}
