/**
 * The production server: `npm run build`, then `npm start`.
 *
 * It adds the one thing `next start` lacks. Visitors can send any
 * X-Forwarded-For header they like, and Next.js passes it on without saying
 * where the connection really came from. Rate limits and AI spending limits
 * count per address, so this server adds the real one at the end.
 */
import { createServer } from 'node:http';

process.env.NODE_ENV ??= 'production'; // before anything reads it

export async function startServer({ port, hostname }) {
  const { default: next } = await import('next');
  const app = next({ dev: false, dir: import.meta.dirname });
  await app.prepare();
  const handle = app.getRequestHandler();

  const server = createServer((req, res) => {
    req.headers['x-forwarded-for'] = [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
    handle(req, res);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, hostname, resolve);
  });
  return {
    port: server.address().port,
    close: async () => {
      server.closeIdleConnections();
      await new Promise((resolve) => server.close(resolve));
      await app.close();
    },
    closeNow: () => server.closeAllConnections(),
  };
}

async function main() {
  await import('./src/server/env.js');
  const { default: config } = await import('./src/server/config.js'); // refuses an unsafe JWT_SECRET
  const { status } = await import('./src/server/db/migrate.js');

  const server = await startServer({ port: config.port });
  console.log(`🚀 Sellumi.ai is running on http://localhost:${server.port}`);
  if (!config.publicUrl) console.warn('⚠️  PUBLIC_URL is not set, so Telegram cannot be connected and links in emails lead to localhost.');
  if (!config.smtpUrl || !config.mailFrom) console.warn('⚠️  Email is not set up: no password resets and no problem alerts.');
  else if (!config.alertEmail) console.warn('⚠️  ALERT_EMAIL is not set, so nobody is told when something breaks.');
  console.log(config.llmApiKey ? `🤖 AI: on (${config.llmModel})` : '🤖 AI: off. Set LLM_API_KEY to turn replies on.');
  await status()
    .then(({ pending }) => {
      if (pending.length) console.warn(`⚠️  ${pending.length} database migration(s) pending. Run: npm run migrate`);
    })
    .catch(() => console.warn('⚠️  The database cannot be reached.'));

  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => server.close().finally(() => process.exit(0))); // lets open requests finish
  }
}

if (process.argv[1] && import.meta.filename.toLowerCase() === (await import('node:path')).resolve(process.argv[1]).toLowerCase()) {
  await main();
}
