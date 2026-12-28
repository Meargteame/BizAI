/**
 * Applies pending migrations from ./migrations, in order, each in its own
 * transaction. The database records which have run.
 *
 * To change the schema, add a new file there. Never edit one that has shipped,
 * and never rename one: the database knows them by file name.
 */
import fs from 'node:fs';
import path from 'node:path';
import db from './connection.js';

const options = { directory: path.join(import.meta.dirname, 'migrations') };

export async function migrate() {
  const [, applied] = await db.migrate.latest(options);
  return applied.map((file) => path.basename(file));
}

/** Read-only. Knex's own list command creates its bookkeeping tables. */
export async function status() {
  const files = fs.readdirSync(options.directory).filter((f) => f.endsWith('.js')).sort();
  const versioned = await db.schema.hasTable('knex_migrations');
  const completed = versioned ? (await db('knex_migrations').orderBy('id').select('name')).map((m) => m.name) : [];
  return { completed, pending: files.filter((f) => !completed.includes(f)) };
}
