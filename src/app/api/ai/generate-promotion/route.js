import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { generate } from '#server/services/ai.js';
import { aiFailure, aiLimit } from '#server/services/copilot.js';

export const POST = route(aiLimit, member, async (req) => {
  const { product_id, details, platform } = req.body;
  if (String(details || '').length > 2000 || String(platform || '').length > 100) {
    return fail(422, 'Details must be at most 2000 characters');
  }
  const business = await db('businesses').where({ id: req.businessId }).first();
  let productInfo = '';

  if (product_id) {
    const product = await db('products').where({ id: product_id, business_id: req.businessId }).first();
    if (product) {
      productInfo = `Product: ${product.name}\nPrice: ${product.price} ${product.currency}\nDescription: ${product.description || ''}`;
    }
  }

  const prompt = `Generate a promotional social media post for:

Business: ${business.name}
${business.location ? `Location: ${business.location}` : ''}
${productInfo}
${details ? `Additional details: ${details}` : ''}
${platform ? `Platform: ${platform}` : 'Platform: General social media'}

Instructions:
- Make it engaging and professional
- Include relevant emojis
- Keep it concise
- Include a call to action
- Do not invent prices or details not provided`;

  const result = await generate({
    businessId: req.businessId,
    userId: req.userId,
    type: 'promotion',
    messages: [{ role: 'user', content: prompt }],
    systemPrompt: 'You are a social media marketing assistant for businesses. Generate engaging promotional content.',
  });
  if (result.status !== 'ok') return aiFailure(result);

  return ok({ message: result.content });
});
