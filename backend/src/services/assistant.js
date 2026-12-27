/** How BizAI answers a customer, the same way on every channel. */
const db = require('../db/connection');
const { buildBusinessContext, searchKnowledge, buildSystemPrompt, generate, unavailableNotice } = require('./ai');

/**
 * How long the AI stays quiet after a person steps in. It ends by itself, so
 * customers are not left in silence when nobody remembers to turn it back on.
 */
const PAUSE_HOURS = 12;

const pauseEnd = () => new Date(Date.now() + PAUSE_HOURS * 60 * 60 * 1000);

async function isPaused(conversationId) {
  const row = await db('conversations').where({ id: conversationId }).where('ai_paused_until', '>', db.fn.now()).first('id');
  return !!row;
}

/**
 * Resolves to { status, role, content }. `content` is what to store and send.
 * It is null when status is "paused": a person is handling the conversation,
 * so nothing may be sent.
 */
async function answerCustomer({ business, conversationId, history = [], text, type, visitor = null, userId = null }) {
  const paused = { status: 'paused', role: null, content: null };
  if (await isPaused(conversationId)) return paused;

  let context = await buildBusinessContext(business.id);
  const knowledge = await searchKnowledge(business.id, text);
  if (knowledge.length > 0) context += `\n\nKnowledge Base:\n${knowledge.join('\n---\n')}`;

  const result = await generate({
    businessId: business.id, userId, visitor, type,
    messages: [...history, { role: 'user', content: text }],
    systemPrompt: buildSystemPrompt(context, true, business),
  });

  // The owner may have replied while the AI was writing. Theirs counts.
  if (await isPaused(conversationId)) return paused;

  // A notice is stored as "system", never as an AI answer.
  return result.status === 'ok'
    ? { status: 'ok', role: 'assistant', content: result.content }
    : { status: result.status, role: 'system', content: unavailableNotice(business, text) };
}

module.exports = { answerCustomer, isPaused, pauseEnd };
