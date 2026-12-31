/**
 * Says which settings are missing, and tries the ones that are there.
 * It changes nothing, sends no message and never shows a secret.
 *
 *   npm run check:setup                                      the settings in .env
 *   npm run check:setup -- .env.vercel https://my.vercel.app another file, and the live site
 */
const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('http'));
const site = args.find((a) => a.startsWith('http'))?.replace(/\/+$/, '');
if (file) {
  // Only what is in that file counts, not what .env has besides it.
  const { default: fs } = await import('node:fs');
  const { parseEnv } = await import('node:util');
  const known = Object.keys(parseEnv(fs.readFileSync('.env.example', 'utf8')));
  for (const name of known) process.env[name] = '';
  Object.assign(process.env, parseEnv(fs.readFileSync(file, 'utf8')));
}
await import('../src/server/env.js');
const { default: config } = await import('../src/server/config.js');

const TIMEOUT_MS = 15000;
const get = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
const ok = (text) => ({ mark: '✅', text });
const todo = (text) => ({ mark: '⬜', text });
const bad = (text) => ({ mark: '❌', text });

async function database() {
  const { default: db } = await import('../src/server/db/connection.js');
  const { status } = await import('../src/server/db/migrate.js');
  try {
    const { pending } = await status();
    return pending.length ? bad(`works, but ${pending.length} update(s) are missing. Run: npm run migrate`) : ok('works and is up to date');
  } finally {
    await db.destroy();
  }
}

function secrets() {
  const weak = ['JWT_SECRET', 'CHANNEL_WEBHOOK_SECRET'].filter((name) => (process.env[name] || '').length < 32);
  return weak.length ? todo(`${weak.join(' and ')}: set a random value of at least 32 characters`) : ok('set');
}

async function gemini() {
  if (!config.llmApiKey) return todo('LLM_API_KEY is empty, so the AI is off');
  const res = await get(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.llmModel)}`, { headers: { 'x-goog-api-key': config.llmApiKey } });
  return res.ok ? ok(`the key works with ${config.llmModel}. This cannot see whether billing is on`) : bad(`Google refused the key or the model (${res.status})`);
}

const NOT_SET = 'not set, so its button is hidden';

/** Telegram looks at the code before the secret, so only a real sign-in shows whether they are right. */
function telegramSignIn() {
  const { clientId, clientSecret } = config.telegramLogin;
  if (!clientId && !clientSecret) return todo(NOT_SET);
  return clientId && clientSecret ? todo('set, but only trying the button shows whether it works') : bad('the ID or the secret is missing');
}

/** The bot that sellers connect their account to. */
async function telegramBot() {
  if (!config.telegramBotToken) return process.env.TELEGRAM_BOT_TOKEN ? bad('TELEGRAM_BOT_TOKEN is not a whole token') : todo('TELEGRAM_BOT_TOKEN is empty, so every seller needs a bot of their own');
  const ask = async (method) => (await get(`https://api.telegram.org/bot${config.telegramBotToken}/${method}`)).json();
  const me = await ask('getMe');
  if (!me.ok) return bad('Telegram does not accept the token');
  const name = `@${me.result.username}`;
  if (!me.result.can_connect_to_business) return bad(`${name}: turn on Secretary Mode in @BotFather`);
  if (!me.result.can_manage_bots) return bad(`${name}: turn on Bot Management Mode in @BotFather, so that it can make bots for shops`);
  const { result: hook } = await ask('getWebhookInfo');
  if (!hook?.url) return bad(`${name} is not connected to the site yet. Redeploy, or run: npm run bot:connect`);
  if (site && !hook.url.startsWith(`${site}/`)) return bad(`${name} sends its messages to another address`);
  return ok(`${name} is connected to ${new URL(hook.url).host}`);
}

/** Offers a made-up code. Google's answer says whether the ID and secret belong together. */
async function googleSignIn() {
  const login = config.googleLogin;
  if (!login.clientId && !login.clientSecret) return todo(NOT_SET);
  if (!login.clientId || !login.clientSecret) return bad('the ID or the secret is missing');
  const res = await get('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${Buffer.from(`${encodeURIComponent(login.clientId)}:${encodeURIComponent(login.clientSecret)}`).toString('base64')}`,
    },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: 'check', client_id: login.clientId, redirect_uri: `${config.appUrl}/`, code_verifier: 'x'.repeat(43) }),
  });
  const { error } = await res.json().catch(() => ({}));
  if (['invalid_client', 'unauthorized_client'].includes(error) || res.status === 401) return bad('the ID and the secret do not belong together');
  if (['invalid_grant', 'invalid_request', 'redirect_uri_mismatch'].includes(error)) return ok('the ID and the secret are accepted. Try the button once to check the address');
  return bad(`an unexpected answer (${res.status}). Try the button to be sure`);
}

async function email() {
  if (!config.smtpUrl && !config.mailFrom) return todo('SMTP_URL and MAIL_FROM are empty, so nobody can reset a password');
  if (!config.smtpUrl || !config.mailFrom) return bad('SMTP_URL or MAIL_FROM is missing');
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport(config.smtpUrl, { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  try {
    await transport.verify();
  } catch (err) {
    return bad(err.code === 'EAUTH' ? 'the email service refused the name or password' : `the email service cannot be reached (${err.code || 'unknown'})`);
  } finally {
    transport.close();
  }
  const missing = [!config.alertEmail && 'ALERT_EMAIL', !config.contactEmail && 'CONTACT_EMAIL'].filter(Boolean);
  return missing.length ? todo(`sending works. Still empty: ${missing.join(' and ')}`) : ok('sending works');
}

async function whatsapp() {
  const { whatsappAppSecret: secret, whatsappVerifyToken: verify, whatsappAccessToken: token } = config;
  if (!secret && !verify && !token) return todo('not set (optional)');
  if (!secret || !verify || !token) return bad('WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN and WHATSAPP_ACCESS_TOKEN are needed together');
  const res = await get('https://graph.facebook.com/v26.0/me', { headers: { Authorization: `Bearer ${token}` } });
  return res.ok ? ok('Meta accepts the access token') : bad(`Meta refused the access token (${res.status})`);
}

async function liveSite() {
  if (!site) return todo('add its address to this command to check it');
  const res = await get(`${site}/api/health`);
  const body = await res.json().catch(() => null);
  if (body?.service !== 'Sellumi.ai') return bad(`Sellumi.ai does not answer at this address (${res.status})`);
  return body.database ? ok('online, with its database') : bad('online, but it cannot reach its database');
}

const checks = {
  Database: database,
  'Server secrets': secrets,
  'Gemini AI': gemini,
  'Live site': liveSite,
  'Google sign-in': googleSignIn,
  'Telegram bot': telegramBot,
  'Telegram sign-in': telegramSignIn,
  Email: email,
  WhatsApp: whatsapp,
};
const results = await Promise.all(Object.entries(checks).map(async ([name, check]) => {
  // Only the kind of error: its message can hold an address with a password.
  const result = await Promise.resolve().then(check).catch((err) => bad(`could not be checked (${err.name === 'TimeoutError' ? 'no answer in time; is the internet on?' : err.cause?.code || err.code || err.name})`));
  return { name, ...result };
}));
console.log(`\nSettings in ${file || '.env'}\n`);
for (const { name, mark, text } of results) console.log(`${mark} ${name.padEnd(17)} ${text}`);
console.log('');
process.exit(results.some((r) => r.mark === '❌') ? 1 : 0);
