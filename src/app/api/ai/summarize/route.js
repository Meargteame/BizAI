import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { generate } from '#server/services/ai.js';
import { aiFailure, aiLimit } from '#server/services/copilot.js';
import * as check from '#server/validate.js';

export const POST = route(aiLimit, member, check.fields({
  conversation_id: check.uuid('conversation ID'),
}), async (req) => {
  const { conversation_id } = req.body;

  const conv = await db('conversations').where({ id: conversation_id, business_id: req.businessId }).first();
  if (!conv) return fail(404, 'Conversation not found');

  const messages = await db('messages').where({ conversation_id }).orderBy('created_at', 'asc');
  const transcript = messages.map(m => `${m.role}: ${m.content}`).join('\n');

  const prompt = `Summarize this customer conversation:

${transcript}

Provide:
1. Customer intent (what they wanted)
2. Important details mentioned
3. Recommended next action`;

  const result = await generate({
    businessId: req.businessId,
    userId: req.userId,
    type: 'summarize',
    messages: [{ role: 'user', content: prompt }],
    systemPrompt: 'You are a business conversation analyst. Summarize conversations concisely.',
  });
  if (result.status !== 'ok') return aiFailure(result);

  return ok({ summary: result.content });
});
