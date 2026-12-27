/**
 * Applies pending migrations from ./migrations, in order, each in its own
 * transaction. The database records which have run.
 *
 * To change the schema, add a new file there. Never edit one that has shipped.
 *
 *   npm run migrate          apply pending migrations
 *   npm run migrate:status   list applied and pending ones, changing nothing
 */
const fs = require('fs');
const path = require('path');
const db = require('./connection');

const options = { directory: path.join(__dirname, 'migrations') };

async function migrate() {
  const [, applied] = await db.migrate.latest(options);
  return applied.map((file) => path.basename(file));
}

/** Read-only. Knex's own list command creates its bookkeeping tables. */
async function status() {
  const files = fs.readdirSync(options.directory).filter((f) => f.endsWith('.js')).sort();
  const versioned = await db.schema.hasTable('knex_migrations');
  const completed = versioned ? (await db('knex_migrations').orderBy('id').select('name')).map((m) => m.name) : [];
  return { completed, pending: files.filter((f) => !completed.includes(f)) };
}

async function main() {
  if (process.argv.includes('--status')) {
    const { completed, pending } = await status();
    completed.forEach((name) => console.log(`  ✅ ${name}`));
    pending.forEach((name) => console.log(`  ⏳ ${name} (pending)`));
    return;
  }
  const applied = await migrate();
  applied.forEach((name) => console.log(`  ✅ ${name}`));
  console.log(applied.length ? '\n✅ Database is up to date.' : '✅ Nothing to do; database is up to date.');
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrate;
module.exports.status = status;
