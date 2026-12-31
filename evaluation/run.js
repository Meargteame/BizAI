/**
 * Asks the real AI every question in questions.js and marks the answers.
 *
 *   npm run evaluate                 all questions, with the key in .env
 *   npm run evaluate -- am-kemis no- only questions whose name starts like this
 *
 * It uses a throwaway database with a made-up shop, so your own data is not
 * touched or sent anywhere. The answers go to evaluation/results/ so that
 * someone who speaks Amharic can read them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { shop, products, faqs, policies } from './shop.js';
import { questions as allQuestions } from './questions.js';
import { score, summarize } from './score.js';

const AT_ONCE = 4;
const TRIES = 8;

/** Runs `work` for every item, a few at a time, and keeps the order. */
async function inParallel(items, work) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  }));
  return results;
}

/** Asks each question the way a visitor of the chat page does. `app` comes from startTestApp(). */
export async function evaluate(app, questions = allQuestions, onAnswer = () => {}) {
  const owner = await app.createOwner('evaluation');
  const send = async (method, route, body) => {
    const res = await app.request(method, route, { token: owner.token, body });
    if (res.status >= 300) throw new Error(`${method} ${route} failed: ${res.text}`);
    return res.body.data;
  };
  const { slug } = await send('PUT', '/api/business', shop);
  for (const p of products) await send('POST', '/api/products', p);
  for (const f of faqs) await send('POST', '/api/faqs', f);
  for (const p of policies) await send('POST', '/api/policies', p);

  return inParallel(questions, async (question) => {
    let answer = {};
    let seconds = 0;
    for (const message of [question.ask].flat()) {
      const start = Date.now();
      answer = await send('POST', `/api/public/chat/${slug}`, { message, conversation_id: answer.conversation_id });
      seconds = (Date.now() - start) / 1000;
      if (['disabled', 'error', 'limited'].includes(answer.ai_status)) {
        throw new Error(`The AI did not answer (${answer.ai_status}). See the message above for the reason.`);
      }
    }
    const chat = await app.db('conversations').where({ 'conversations.id': answer.conversation_id })
      .leftJoin('leads', 'leads.id', 'conversations.lead_id').first('handoff_at', 'leads.phone');
    const done = { handoff: !!chat.handoff_at, phone: chat.phone };
    const result = { question, reply: answer.reply, status: answer.ai_status, seconds, done, marks: score(question, answer.reply, done) };
    onAnswer(result);
    return result;
  });
}

function report(results, { model, cost, retries }) {
  const lines = [`# AI evaluation, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
    `Model: ${model}. ${results.length} questions, $${cost.toFixed(4)}, ${retries} answer(s) corrected before sending.`, '',
    '| Check | Result | Needed | |', '|---|---|---|---|',
    ...summarize(results).map((s) => `| ${s.label} | ${s.right} of ${s.of} (${Math.round(s.share * 100)}%) | ${s.bar * 100}% | ${s.passed ? 'pass' : '**FAIL**'} |`), '',
    'The marks come from simple rules. Please also read the answers: is the Amharic natural, polite and true?', ''];
  for (const { question, reply, seconds, done, marks } of results) {
    lines.push(`## ${marks.problems.length ? '❌' : '✅'} ${question.id}`, '',
      ...[question.ask].flat().map((ask) => `**Customer:** ${ask}  `), `**AI** (${seconds.toFixed(1)} s): ${reply.replace(/\n/g, '  \n')}`, '',
      ...(done.handoff || done.phone ? [`Did: ${[done.handoff && 'told the shop', done.phone && `saved ${done.phone}`].filter(Boolean).join(', ')}`, ''] : []),
      ...(marks.problems.length ? [`Problems: ${marks.problems.join('; ')}`, ''] : []));
  }
  return lines.join('\n');
}

/** Free keys allow only a few questions a minute. When Google says to wait, all questions wait. */
let waitUntil = 0;
async function callGoogle(realFetch, call) {
  for (let attempt = 1; ; attempt++) {
    while (Date.now() < waitUntil) await new Promise((resolve) => { setTimeout(resolve, waitUntil - Date.now() + Math.random() * 3000); });
    const response = await realFetch(call.url, { method: 'POST', headers: call.headers, body: JSON.stringify(call.body), signal: call.signal })
      .catch(() => new Response('{}', { status: 503 })); // a dropped connection
    if (response.status === 503 && attempt < TRIES) {
      waitUntil = Math.max(waitUntil, Date.now() + 5000);
      continue;
    }
    if (response.status !== 429) return response;
    const details = (await response.json().catch(() => ({}))).error?.details || [];
    const limits = details.flatMap((d) => d.violations || []).map((v) => `${v.quotaId} (${v.quotaValue})`).join(', ');
    if (attempt === TRIES || /PerDay/.test(limits)) {
      console.error(`Google's limit for this key is reached: ${limits || 'no details given'}`);
      return new Response('{}', { status: 429 });
    }
    const seconds = parseFloat(details.find((d) => d.retryDelay)?.retryDelay) || 15;
    waitUntil = Math.max(waitUntil, Date.now() + seconds * 1000);
  }
}

async function main() {
  try { process.loadEnvFile(path.join(import.meta.dirname, '..', '.env')); } catch { /* there is none */ }
  const { LLM_API_KEY, LLM_MODEL = '' } = process.env;
  if (!LLM_API_KEY) {
    console.error('There is no AI key yet. Make one at https://aistudio.google.com/apikey and add it to .env as LLM_API_KEY=...');
    process.exitCode = 2;
    return;
  }
  const wanted = process.argv.slice(2);
  const questions = allQuestions.filter((q) => !wanted.length || wanted.some((w) => q.id.startsWith(w)));

  const realFetch = globalThis.fetch;
  const { startTestApp } = await import('../tests/helpers/testApp.js');
  const app = await startTestApp({ realServer: false, env: {
    LLM_API_KEY, LLM_MODEL, LLM_TIMEOUT_MS: '280000', AI_DAILY_BUDGET_USD: '10', AI_VISITOR_BUDGET_PERCENT: '100',
  } });
  try {
    app.ai.handler = (call) => callGoogle(realFetch, call);
    console.log(`Asking ${questions.length} questions...\n`);
    const results = await evaluate(app, questions, ({ question, reply, marks }) => {
      console.log(`${marks.problems.length ? '✖' : '✔'} ${question.id}${marks.problems.length ? `: ${marks.problems.join('; ')}\n    ${reply}` : ''}`);
    });

    const { cost } = await app.db('ai_generations').sum('estimated_cost as cost').first();
    const model = (await app.db('ai_generations').first('model')).model;
    const retries = app.ai.calls.filter(({ body }) => JSON.stringify(body).includes('CORRECTION: ') && body.contents.at(-1).parts[0].text).length;
    const folder = path.join(import.meta.dirname, 'results');
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, `${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.md`);
    fs.writeFileSync(file, report(results, { model, cost: Number(cost), retries }));

    const summary = summarize(results);
    console.log('');
    for (const s of summary) console.log(`${s.passed ? 'PASS' : 'FAIL'}  ${s.label}: ${s.right} of ${s.of} (needs ${s.bar * 100}%)`);
    console.log(`\nCost: $${Number(cost).toFixed(4)}. Read every answer in ${path.relative(process.cwd(), file)}`);
    if (summary.some((s) => !s.passed)) process.exitCode = 1;
  } finally {
    await app.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
