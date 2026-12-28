import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { buildBusinessContext, generate } from '#server/services/ai.js';
import { aiFailure, aiLimit } from '#server/services/copilot.js';
import * as check from '#server/validate.js';

export const POST = route(aiLimit, member, check.fields({
  customer_message: check.text({ max: 4000 }, 'Customer message is required', 'Message is too long (max 4000 characters)'),
  tone: check.optional(check.text({ min: 0, max: 50 }, 'Invalid tone')),
}), async (req) => {
  const { customer_message, tone } = req.body;

  const businessContext = await buildBusinessContext(req.businessId);
  const toneStyle = tone || 'professional';

  const prompt = `Write a ${toneStyle} reply to this customer message:

"${customer_message}"

Use only the following business information:
${businessContext}

If you don't have the answer, say so politely.`;

  const result = await generate({
    businessId: req.businessId,
    userId: req.userId,
    type: 'write_reply',
    messages: [{ role: 'user', content: prompt }],
    systemPrompt: 'You are a customer service assistant. Write helpful replies on behalf of the business.',
  });
  if (result.status !== 'ok') return aiFailure(result);

  return ok({ reply: result.content });
});
