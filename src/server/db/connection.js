import knex from 'knex';
import pg from 'pg';
import config from '../config.js';

// Return DATE columns as plain "YYYY-MM-DD". The default converts them to a
// timestamp, which moves the day whenever the server is not on UTC.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

// Kept on globalThis: Next.js can load this file more than once, and in
// development does so after every edit. Each copy would open its own connections.
const db = globalThis.__bizaiDb ??= knex({
  client: 'pg',
  connection: {
    connectionString: config.databaseUrl,
    keepAlive: true, // notices a connection that has silently died
    connectionTimeoutMillis: 8000, // a stalled attempt fails instead of keeping someone waiting
  },
  pool: {
    min: 0, // a hosted database closes idle connections when it goes to sleep
    max: 10,
    idleTimeoutMillis: 4 * 60 * 1000, // connecting to a hosted database can take seconds
  },
});

export default db;
