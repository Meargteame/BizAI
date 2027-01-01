/** Settings from the environment. Next.js loads .env files itself; scripts import env.js first. */
import crypto from 'node:crypto';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * There is deliberately no built-in fallback secret: anyone who can read this
 * repository could use it to sign a token for any account.
 */
function resolveJwtSecret() {
  // Building the app needs no secret, and none ends up in the build.
  if (process.env.NEXT_PHASE === 'phase-production-build') return '';
  const secret = process.env.JWT_SECRET || '';
  const weak = secret.length < 32 || /change|placeholder|example|your[-_]/i.test(secret);
  if (isProduction && weak) {
    throw new Error('JWT_SECRET must be a random value of at least 32 characters in production');
  }
  if (!secret) {
    console.warn('JWT_SECRET is not set. Using a temporary one; logins will not survive a restart.');
    return crypto.randomBytes(32).toString('hex');
  }
  return secret;
}

const DEFAULT_LLM_MODEL = 'gemini-3.5-flash-lite';

// Models Google has shut down. Calling one can only fail.
const RETIRED_LLM_MODELS = /^gemini-(1\.\d|2\.0)-|^gemini-(3-pro|3\.1-flash-lite)-preview$/;

function resolveLlmModel() {
  const model = process.env.LLM_MODEL || DEFAULT_LLM_MODEL;
  if (!RETIRED_LLM_MODELS.test(model)) return model;
  console.warn(`LLM_MODEL "${model}" has been shut down by Google. Using "${DEFAULT_LLM_MODEL}" instead; please update your .env file.`);
  return DEFAULT_LLM_MODEL;
}

/** A broken limit must not mean "no limit", so an unreadable value uses the default. */
function resolveDailyBudget() {
  const raw = process.env.AI_DAILY_BUDGET_USD;
  if (raw === undefined || raw.trim() === '') return 1;
  const value = Number(raw);
  if (Number.isFinite(value) && value >= 0) return value;
  console.warn('AI_DAILY_BUDGET_USD is not a valid amount. Using 1 USD per business per day.');
  return 1;
}

/** The most of a business's daily AI budget that one visitor may use. */
function resolveVisitorPercent() {
  const raw = process.env.AI_VISITOR_BUDGET_PERCENT;
  if (raw === undefined || raw.trim() === '') return 20;
  const value = Number(raw);
  if (value > 0 && value <= 100) return value;
  console.warn('AI_VISITOR_BUDGET_PERCENT must be above 0 and at most 100. Using 20.');
  return 20;
}

/**
 * How many reverse proxies stand in front of this server. Visitors could fake
 * their address if this were too high, so an unreadable value means none.
 */
function resolveProxyHops() {
  const raw = process.env.TRUST_PROXY_HOPS;
  if (raw === undefined || raw.trim() === '') return 0;
  const value = Number(raw);
  if (Number.isInteger(value) && value >= 0 && value <= 10) return value;
  console.warn('TRUST_PROXY_HOPS must be a whole number from 0 to 10. Using 0.');
  return 0;
}

/**
 * Where the internet reaches this server. Telegram only delivers to https.
 * Vercel tells us the address itself; a test deployment there must not take
 * over the bots of the real one.
 */
function resolvePublicUrl() {
  const { VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL: onVercel } = process.env;
  const raw = (process.env.PUBLIC_URL || '').trim() || (VERCEL_ENV === 'production' && onVercel ? `https://${onVercel}` : '');
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:') return url.origin;
  } catch { /* reported below */ }
  console.warn('PUBLIC_URL must be an https address, such as https://bizai.example.com. Ignoring it.');
  return '';
}

/** The platform's own Telegram bot. The number before the colon is its ID. */
function resolveBotToken() {
  const raw = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!raw || /^\d{5,20}:[A-Za-z0-9_-]{30,100}$/.test(raw)) return raw;
  console.warn('TELEGRAM_BOT_TOKEN does not look like a token from @BotFather. Ignoring it.');
  return '';
}

const publicUrl = resolvePublicUrl();
const port = parseInt(process.env.PORT || '5180', 10);

const config = {
  port,
  nodeEnv: process.env.NODE_ENV || 'development',

  // Database
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:root@localhost:5432/bizai',

  // JWT
  jwtSecret: resolveJwtSecret(),
  jwtExpirationHours: 30 * 24, // a password reset ends sessions earlier, see auth.js

  // LLM
  llmApiKey: process.env.LLM_API_KEY || '',
  llmModel: resolveLlmModel(),
  aiDailyBudgetUsd: resolveDailyBudget(), // per business
  aiVisitorBudgetPercent: resolveVisitorPercent(),
  llmTimeoutMs: parseInt(process.env.LLM_TIMEOUT_MS || '20000', 10),

  // Inbound channel webhooks. Each stays disabled until its secret is set.
  channelWebhookSecret: process.env.CHANNEL_WEBHOOK_SECRET || '',
  telegramBotToken: resolveBotToken(), // the bot that sellers connect their own account to
  whatsappAppSecret: process.env.WHATSAPP_APP_SECRET || '',
  whatsappAccessToken: process.env.WHATSAPP_ACCESS_TOKEN || '', // without it, WhatsApp messages are only stored
  whatsappVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN || '',

  // How long to wait for the rest of a question on WhatsApp and in a seller's own Telegram account
  answerDelayMs: parseInt(process.env.ANSWER_DELAY_MS || '7000', 10),

  trustProxyHops: resolveProxyHops(),
  publicUrl,
  // Where links in emails lead
  appUrl: publicUrl || `http://localhost:${port}`,

  // Signing in with other accounts. Each is offered once both values are set.
  googleLogin: { clientId: process.env.GOOGLE_CLIENT_ID || '', clientSecret: process.env.GOOGLE_CLIENT_SECRET || '' },
  telegramLogin: { clientId: process.env.TELEGRAM_LOGIN_CLIENT_ID || '', clientSecret: process.env.TELEGRAM_LOGIN_CLIENT_SECRET || '' },

  // Email. Without both, password reset is off outside development.
  smtpUrl: process.env.SMTP_URL || '',
  mailFrom: process.env.MAIL_FROM || '',

  // Where problems on the server are reported, if email is set up
  alertEmail: process.env.ALERT_EMAIL || '',
  contactEmail: process.env.CONTACT_EMAIL || '', // shown on the privacy page and when password reset is off

  // Google accounts that may open the page about all shops, see adminOnly in auth.js
  adminEmails: (process.env.ADMIN_EMAILS || '').toLowerCase().split(',').map((e) => e.trim()).filter(Boolean),

  cronSecret: process.env.CRON_SECRET || '', // optional, see api/cron/daily

  // What a shop pays. Free for everybody until both the price and how to pay are set.
  planPriceBirr: Math.max(0, Number(process.env.PLAN_PRICE_BIRR) || 0),
  planPaymentInfo: (process.env.PLAN_PAYMENT_INFO || '').trim(),
  trialDays: Math.max(1, Number.parseInt(process.env.TRIAL_DAYS || '30', 10) || 30),

  // Rate limiting. Many phones can share one address of a mobile operator.
  publicRateLimitPerMinute: parseInt(process.env.PUBLIC_RATE_LIMIT_PER_MINUTE || '100', 10),
  aiRateLimitPerMinute: parseInt(process.env.AI_RATE_LIMIT_PER_MINUTE || '20', 10),
};

export default config;
