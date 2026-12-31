/**
 * Starts the real app against a throwaway database.
 *
 * Every test file gets its own `bizai_test_*` database, created from the
 * migrations and dropped afterwards, so tests never touch development data and
 * files can run in parallel. No request ever reaches a real AI provider.
 */
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import bcrypt from 'bcryptjs';
import { Client } from 'pg';

const ROOT = path.join(import.meta.dirname, '..', '..');
const REAL_SERVER = process.env.BIZAI_TEST_SERVER === 'next';

const AI_HOST = 'generativelanguage.googleapis.com';

function runScript(file, env) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', file)], { cwd: ROOT, env, encoding: 'utf8', timeout: 60000 });
  if (r.status !== 0) throw new Error(`${file} failed:\n${r.stdout}\n${r.stderr}`);
  return r.stdout + r.stderr;
}

async function startTestApp({ seed = false, env = {}, realServer = REAL_SERVER } = {}) {
  try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* there is none */ }
  const adminUrl = new URL(process.env.TEST_DATABASE_ADMIN_URL || process.env.DATABASE_URL
    || 'postgresql://postgres:root@localhost:5432/bizai'); // the app's own default
  if (!['localhost', '127.0.0.1', '[::1]'].includes(adminUrl.hostname)) {
    throw new Error('Tests only run against a local PostgreSQL server');
  }

  const name = `bizai_test_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${name}`;

  Object.assign(process.env, {
    NODE_ENV: realServer ? 'production' : 'test',
    DATABASE_URL: testUrl.toString(),
    JWT_SECRET: crypto.randomBytes(32).toString('hex'),
    LLM_API_KEY: '',
    LLM_MODEL: '',
    AI_DAILY_BUDGET_USD: '',
    AI_VISITOR_BUDGET_PERCENT: '',
    TRUST_PROXY_HOPS: '',
    PUBLIC_URL: '',
    SMTP_URL: '', // tests never send real email
    MAIL_FROM: '',
    GOOGLE_CLIENT_ID: '',
    TELEGRAM_LOGIN_CLIENT_ID: '',
    CHANNEL_WEBHOOK_SECRET: crypto.randomBytes(32).toString('hex'),
    TELEGRAM_BOT_TOKEN: '',
    WHATSAPP_APP_SECRET: 'test-app-secret',
    WHATSAPP_VERIFY_TOKEN: 'test-verify-token',
    WHATSAPP_ACCESS_TOKEN: '',
    PUBLIC_RATE_LIMIT_PER_MINUTE: '1000',
    AI_RATE_LIMIT_PER_MINUTE: '1000',
    ...env,
  });

  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`create database ${name}`);
  // Throwaway data need not survive a power cut. This only speeds up commits.
  await admin.query(`alter database ${name} set synchronous_commit = off`);
  const dropDatabase = async () => {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  };

  try {
    // App code loaded before this point has already read .env and would use the
    // development database. Stop before touching it.
    const { default: config } = await import('#server/config.js');
    if (config.databaseUrl !== testUrl.toString()) {
      throw new Error('App code was loaded before startTestApp(), so it is not using the test database. Require it afterwards.');
    }
    const { migrate } = await import('#server/db/migrate.js');
    const log = console.log;
    console.log = () => {};
    try { await migrate(); } finally { console.log = log; }
    if (seed) runScript('seed.js', { ...process.env, NODE_ENV: 'test' });

    const { default: db } = await import('#server/db/connection.js');
    const server = realServer
      ? await (await import('../../server.js')).startServer({ port: 0, hostname: '127.0.0.1' })
      : await (await import('./routes.js')).startRoutes();
    const url = `http://127.0.0.1:${server.port}`;

    // Intercept AI calls; everything else uses the network normally.
    const realFetch = globalThis.fetch;
    const ai = { calls: [], handler: null };
    const telegram = { calls: [], handler: () => ({ ok: true, result: true }), file: null };
    globalThis.fetch = async (input, init) => {
      const target = String(input?.url || input);
      const bot = target.match(/^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/);
      if (bot) {
        const call = { token: bot[1], method: bot[2], params: init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(init.body) };
        telegram.calls.push(call);
        const body = await telegram.handler(call);
        return new Response(JSON.stringify(body), { status: body.error_code || 200 });
      }
      if (target.startsWith('https://api.telegram.org/file/')) return new Response(telegram.file, { status: telegram.file ? 200 : 404 });
      if (!target.includes(AI_HOST)) return realFetch(input, init);
      const call = { url: target, headers: init.headers, body: JSON.parse(init.body), signal: init.signal };
      ai.calls.push(call);
      if (!ai.handler) throw new Error('Unexpected AI call in test');
      return ai.handler(call);
    };

    const request = async (method, route, { body, token, headers = {}, raw } = {}) => {
      const res = await realFetch(url + route, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
        body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* plain text response */ }
      return { status: res.status, body: json, text, headers: res.headers };
    };

    const createOwner = async (label) => {
      const email = `${label}-${crypto.randomBytes(3).toString('hex')}@example.com`;
      const password = 'Password123!';
      // Cheap hash for fixtures only; registration itself is covered by the journey tests.
      await db('users').insert({ name: `${label} owner`, email, password_hash: await bcrypt.hash(password, 4) });
      const login = await request('POST', '/api/auth/login', { body: { email, password } });
      const { token } = login.body.data;
      const biz = await request('POST', '/api/business', { token, body: { name: `${label} shop` } });
      return { token, email, password, business: biz.body.data };
    };

    return {
      url, db, ai, telegram, request, createOwner, realServer,
      migrateAgain: () => runScript('migrate.js', process.env),
      close: async () => {
        globalThis.fetch = realFetch;
        server.closeNow();
        await server.close();
        await db.destroy();
        await dropDatabase();
      },
    };
  } catch (err) {
    await dropDatabase();
    throw err;
  }
}

/** A successful Gemini-shaped reply. */
const aiReply = (text) => aiTurn([{ text }]);

/** The same, in pieces. `wait` runs before each piece after the first. */
const aiStream = (pieces, { wait = () => {}, finishReason = 'STOP' } = {}) => new Response(new ReadableStream({
  async start(controller) {
    for (const [i, text] of pieces.entries()) {
      if (i) await wait();
      const last = i === pieces.length - 1;
      const data = { candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(last && { finishReason }) }], usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 } };
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(data)}\r\n\r\n`));
    }
    controller.close();
  },
}), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });

/** The AI asks for actions first: aiAsks(['save_contact', { phone: '0911…' }]) */
const aiAsks = (...calls) => aiTurn(calls.map(([name, args], i) => (
  { functionCall: { id: `call-${i}`, name, args }, ...(i === 0 && { thoughtSignature: 'signed' }) }
)));

function aiTurn(parts) {
  return new Response(JSON.stringify({
    candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 30 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

/**
 * Runs `send` `count` times in parallel, holding every AI call open until each
 * request has either reached the AI or been answered without it. All calls
 * really overlap, however slow the machine is.
 */
async function allAtOnce(ai, count, send) {
  let [atAI, answered] = [0, 0];
  let release;
  const everyoneDecided = new Promise((r) => { release = r; });
  const check = () => { if (atAI + answered >= count) release(); };
  const before = ai.handler;
  ai.handler = async () => { atAI++; check(); await everyoneDecided; return aiReply('ok'); };
  try {
    return await Promise.all(Array.from({ length: count }, () => send().finally(() => { answered++; check(); })));
  } finally {
    ai.handler = before;
  }
}

export { startTestApp, aiReply, aiStream, aiAsks, allAtOnce, ROOT };
