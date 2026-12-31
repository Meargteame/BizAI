/**
 *   npm run migrate          apply pending migrations
 *   npm run migrate:status   list applied and pending ones, changing nothing
 *   (npm run dev)            --check: only warn when something needs attention
 *   (Vercel)                 --deploy: only for the real site, and only when its settings are complete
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

/** Stops a deployment that could not work. The site before it then stays online. */
function checkSettings() {
  const { DATABASE_URL = '', JWT_SECRET = '', CHANNEL_WEBHOOK_SECRET = '' } = process.env;
  const problems = [
    !DATABASE_URL && 'DATABASE_URL is not set.',
    /localhost|127\.0\.0\.1/.test(DATABASE_URL) && 'DATABASE_URL leads to localhost. Use the address from Neon.',
    (JWT_SECRET.length < 32 || /change|placeholder|example|your[-_]/i.test(JWT_SECRET)) && 'JWT_SECRET must be a random value of at least 32 characters.',
    CHANNEL_WEBHOOK_SECRET.length < 32 && 'CHANNEL_WEBHOOK_SECRET must be a random value of at least 32 characters.',
  ].filter(Boolean);
  if (problems.length) throw new Error(`Add these in Vercel under Settings, Environment Variables, and deploy again:\n  - ${problems.join('\n  - ')}`);
  if (!config.publicUrl) console.warn('⚠️  The public address is unknown, so Telegram cannot be connected. Turn on "System Environment Variables" in Vercel.');
  if (!config.llmApiKey) console.warn('⚠️  LLM_API_KEY is not set, so AI replies are off.');
}

async function main() {
  if (process.argv.includes('--deploy')) {
    if (process.env.VERCEL_ENV !== 'production') return console.log('A test deployment: the database is left alone.');
    checkSettings();
  }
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
    console.error('❌ Migration failed:', process.argv.includes('--deploy') ? err.message : err);
    process.exit(1);
  });
