import knex from 'knex';
import pg from 'pg';
import config from '../config.js';

// Return DATE columns as plain "YYYY-MM-DD". The default converts them to a
// timestamp, which moves the day whenever the server is not on UTC.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

// Vercel freezes a server between requests, and its timers with it. The database
// meanwhile drops the idle connections, and the next visitor would get an error.
const FREEZES = !!process.env.VERCEL;
const IDLE_MS = FREEZES ? 1000 : 4 * 60 * 1000; // connecting to a hosted database can take seconds
const CLOSE_CHECK_MS = 500;

function connect() {
  const created = knex(settings);
  if (FREEZES) {
    // Stay awake just long enough to close connections that nobody uses.
    const closed = () => new Promise((resolve) => { setTimeout(resolve, IDLE_MS + 2 * CLOSE_CHECK_MS); });
    // Loaded here, because server.js uses this file before Next.js is ready.
    created.client.pool.on('release', () => import('../lib/later.js').then(({ later }) => later(closed)));
  }
  return created;
}

const settings = {
  client: 'pg',
  connection: {
    connectionString: config.databaseUrl,
    keepAlive: true, // notices a connection that has silently died
    connectionTimeoutMillis: 8000, // a stalled attempt fails instead of keeping someone waiting
  },
  pool: {
    min: 0, // a hosted database closes idle connections when it goes to sleep
    max: 10,
    idleTimeoutMillis: IDLE_MS,
    reapIntervalMillis: CLOSE_CHECK_MS,
  },
};

// Kept on globalThis: Next.js can load this file more than once, and in
// development does so after every edit. Each copy would open its own connections.
const db = globalThis.__bizaiDb ??= connect();

export default db;
