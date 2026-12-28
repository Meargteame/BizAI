import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { factsOf, generate, loadShop } from '#server/services/ai.js';
import { aiFailure, aiLimit } from '#server/services/copilot.js';
import { findWrongAmounts } from '#server/services/priceCheck.js';
import * as check from '#server/validate.js';

export const POST = route(aiLimit, member, check.fields({
  lead_id: check.uuid('lead ID'),
  tone: check.optional(check.text({ min: 0, max: 50 }, 'Invalid tone')),
  language: check.optional(check.oneOf(['en', 'am'], 'Language must be "en" or "am"')),
}), async (req) => {
  const { lead_id, tone, language } = req.body;

  const lead = await db('leads').where({ id: lead_id, business_id: req.businessId }).first();
  if (!lead) return fail(404, 'Lead not found');

  const shop = await loadShop(req.businessId);
  const { business } = shop;
  const prices = shop.products.filter((p) => p.is_available && p.price !== null)
    .map((p) => `- ${p.name}: ${Number(p.price)} ${p.currency || business.currency || 'ETB'}`).join('\n');

  // Get conversation history for this lead
  let conversationContext = '';
  const ownerSaid = [];
  if (lead.customer_id) {
    const convs = await db('conversations').where({ customer_id: lead.customer_id, business_id: req.businessId });
    for (const conv of convs) {
      const msgs = await db('messages').where({ conversation_id: conv.id }).orderBy('created_at', 'asc');
      for (const m of msgs) {
        conversationContext += `${m.role}: ${m.content}\n`;
        if (m.role === 'owner') ownerSaid.push(m.content);
      }
    }
  }

  const toneInstruction = tone === 'special_offer' ? 'warm and inviting' : tone || 'professional and friendly';
  const langInstruction = language === 'am' ? 'Write the follow-up message in Amharic.' : 'Write in English.';

  const prompt = `Generate a follow-up message for a customer.

Business: ${business.name}
Customer Name: ${lead.name || 'Customer'}
Interest: ${lead.interest || 'General inquiry'}
${prices ? `\nPrices:\n${prices}\n` : ''}${conversationContext ? `\nConversation History:\n${conversationContext}` : ''}

Instructions:
- Write a ${toneInstruction} follow-up message
- ${langInstruction}
- Keep it concise and actionable
- Include the business name at the end
- Do not make up offers, discounts or prices. Use only the prices above. If this should be a special offer and the business has not said which, leave a gap to fill in: [your offer]`;

  const result = await generate({
    businessId: req.businessId,
    userId: req.userId,
    type: 'follow_up',
    messages: [{ role: 'user', content: prompt }],
    systemPrompt: 'You are a professional business communication assistant. Generate follow-up messages for businesses to send to their customers.',
  });
  if (result.status !== 'ok') return aiFailure(result);

  return ok({
    message: result.content,
    // The owner reads this before sending it, so it is a warning, not a refusal.
    unknown_amounts: findWrongAmounts(result.content, { ...factsOf(shop), ownerSaid }),
  });
});
