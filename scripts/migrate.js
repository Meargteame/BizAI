/**
 *   npm run migrate          apply pending migrations
 *   npm run migrate:status   list applied and pending ones, changing nothing
 *   (npm run dev)            --check: only warn when something needs attention
 */
import '../src/server/env.js';
import config from '../src/server/config.js';
import { migrate, status } from '../src/server/db/migrate.js';

async function check() {
  try {
    const { pending } = await status();
    if (pending.length) console.warn(`⚠️  ${pending.length} database migration(s) pending. Run: npm run migrate`);
  } catch {
    console.warn('⚠️  The database cannot be reached. Pages open, but signing in will not work. Is PostgreSQL running?');
  }
  if (!config.llmApiKey) console.log('🤖 AI replies are off. Set LLM_API_KEY in .env to turn them on.');
}

async function main() {
  if (process.argv.includes('--check')) return check();
  if (process.argv.includes('--status')) {
    const { completed, pending } = await status();
    completed.forEach((name) => console.log(`  ✅ ${name}`));
    pending.forEach((name) => console.log(`  ⏳ ${name} (pending)`));
    return null;
  }
  const applied = await migrate();
  applied.forEach((name) => console.log(`  ✅ ${name}`));
  console.log(applied.length ? '\n✅ Database is up to date.' : '✅ Nothing to do; database is up to date.');
  return null;
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  });
