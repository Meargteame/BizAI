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
  connection: config.databaseUrl,
  pool: {
    min: 2,
    max: 10,
  },
});

export default db;
