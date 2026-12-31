/**
 * Runs first on Vercel. Stops a deployment that could not work, and says all
 * that is missing at once. The site before it then stays online. It loads no
 * other file, because those refuse to start without these settings.
 */
const { DATABASE_URL = '', JWT_SECRET = '', CHANNEL_WEBHOOK_SECRET = '', TELEGRAM_BOT_TOKEN = '', LLM_API_KEY, PUBLIC_URL, VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL } = process.env;

const problems = [
  !DATABASE_URL && 'DATABASE_URL is not set.',
  /localhost|127\.0\.0\.1/.test(DATABASE_URL) && 'DATABASE_URL leads to localhost. Use the address from Neon.',
  (JWT_SECRET.length < 32 || /change|placeholder|example|your[-_]/i.test(JWT_SECRET)) && 'JWT_SECRET must be a random value of at least 32 characters.',
  CHANNEL_WEBHOOK_SECRET.length < 32 && 'CHANNEL_WEBHOOK_SECRET must be a random value of at least 32 characters.',
  TELEGRAM_BOT_TOKEN && !/^\d{5,20}:[A-Za-z0-9_-]{30,100}$/.test(TELEGRAM_BOT_TOKEN.trim()) && 'TELEGRAM_BOT_TOKEN is not a whole token from @BotFather. It looks like 1234567890:AAE….',
].filter(Boolean);

if (VERCEL_ENV !== 'production') {
  console.log('A test deployment: its settings are not checked.');
} else if (problems.length) {
  console.error(`\n❌ This deployment was stopped, because settings are missing or wrong:\n\n  - ${problems.join('\n  - ')}\n\nIn Vercel open Environment Variables, paste the contents of .env.vercel, tick Production, save, and redeploy.\n`);
  process.exitCode = 1;
} else {
  if (!PUBLIC_URL && !VERCEL_PROJECT_PRODUCTION_URL) console.warn('⚠️  The public address is unknown, so Telegram cannot be connected. Tick "Enable access to System Environment Variables" in Vercel.');
  if (!LLM_API_KEY) console.warn('⚠️  LLM_API_KEY is not set, so AI replies are off.');
  if (!TELEGRAM_BOT_TOKEN) console.warn('⚠️  TELEGRAM_BOT_TOKEN is not set, so every seller needs a bot of their own.');
  console.log('✅ The settings are complete.');
}
