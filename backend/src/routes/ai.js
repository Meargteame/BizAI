const express = require('express');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const db = require('../db/connection');
const config = require('../config');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { activeConversations } = require('../lib/activity');
const { handleValidation } = require('../middleware/validate');
const { buildBusinessContext, searchKnowledge, buildSystemPrompt, generate, loadHistory } = require('../services/ai');

const router = express.Router();

// Rate limiting for AI endpoints
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: config.aiRateLimitPerMinute,
  message: { success: false, error: 'Too many AI requests. Please wait a moment.' },
});

router.use(aiLimiter);

/** Tell the owner plainly that no AI text was produced, and why. */
function sendAIFailure(res, result) {
  if (result.status === 'disabled') {
    return res.status(503).json({
      success: false,
      code: 'ai_disabled',
      error: 'The AI assistant is turned off because no API key is configured on the server.',
    });
  }
  if (result.status === 'limited') {
    return res.status(429).json({
      success: false,
      code: 'ai_limit',
      error: 'Your business has reached its AI limit for today. It resets at midnight.',
    });
  }
  return res.status(502).json({
    success: false,
    code: 'ai_error',
    error: 'The AI service did not respond. Nothing was generated. Please try again in a moment.',
  });
}

// ── POST /api/ai/chat ────────────────────────────
// Business owner AI assistant
router.post('/chat', authenticate, resolveBusiness, [
  body('message')
    .trim()
    .notEmpty().withMessage('Message is required')
    .isLength({ max: 4000 }).withMessage('Message is too long (max 4000 characters)'),
  body('conversation_id')
    .optional({ values: 'falsy' })
    .isUUID().withMessage('Invalid conversation ID'),
  handleValidation,
], async (req, res) => {
  try {
    const { message, conversation_id } = req.body;

    // Build business context
    const businessContext = await buildBusinessContext(req.businessId);

    // Search knowledge base for relevant info
    const knowledgeResults = await searchKnowledge(req.businessId, message);
    let augmentedContext = businessContext;
    if (knowledgeResults.length > 0) {
      augmentedContext += '\n\nRelevant Knowledge:\n' + knowledgeResults.join('\n---\n');
    }

    // Add data context for analytics questions
    const dataContext = await buildDataContext(req.businessId, message);
    if (dataContext) {
      augmentedContext += '\n\nCurrent Business Data:\n' + dataContext;
    }

    const systemPrompt = buildSystemPrompt(augmentedContext, false);

    // Get conversation history if provided
    let conversationMessages = [];
    let convId = conversation_id;

    if (convId) {
      // Only this business's own co-pilot chats. Customer conversations are
      // excluded so owner messages cannot be written into them.
      const conversation = await db('conversations')
        .where({ id: convId, business_id: req.businessId, is_public: false })
        .first('id');
      if (!conversation) {
        return res.status(404).json({ success: false, error: 'Conversation not found' });
      }

      conversationMessages = await loadHistory(convId, 20);
    }

    conversationMessages.push({ role: 'user', content: message });

    const result = await generate({
      businessId: req.businessId, userId: req.userId, type: 'chat', messages: conversationMessages, systemPrompt,
    });
    if (result.status !== 'ok') return sendAIFailure(res, result);

    // Save the exchange only once there is one
    if (!convId) {
      const [conv] = await db('conversations')
        .insert({
          business_id: req.businessId,
          title: message.substring(0, 100),
          channel: 'ai_assistant',
          is_public: false,
        })
        .returning('*');
      convId = conv.id;
    }

    await db('messages').insert({ conversation_id: convId, role: 'user', content: message });
    await db('messages').insert({ conversation_id: convId, role: 'assistant', content: result.content });
    await db('conversations').where({ id: convId, business_id: req.businessId }).update({ updated_at: new Date() });

    return res.json({
      success: true,
      data: {
        message: result.content,
        conversation_id: convId,
      },
    });
  } catch (err) {
    console.error('AI chat error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong with the AI assistant' });
  }
});

// ── POST /api/ai/follow-up ───────────────────────
router.post('/follow-up', authenticate, resolveBusiness, [
  body('lead_id')
    .notEmpty().withMessage('Lead ID is required')
    .isUUID().withMessage('Invalid lead ID'),
  body('tone').optional().trim().isLength({ max: 50 }).withMessage('Invalid tone'),
  body('language').optional().trim().isIn(['en', 'am']).withMessage('Language must be "en" or "am"'),
  handleValidation,
], async (req, res) => {
  try {
    const { lead_id, tone, language } = req.body;

    const lead = await db('leads').where({ id: lead_id, business_id: req.businessId }).first();
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });

    const business = await db('businesses').where({ id: req.businessId }).first();

    // Get conversation history for this lead
    let conversationContext = '';
    if (lead.customer_id) {
      const convs = await db('conversations').where({ customer_id: lead.customer_id, business_id: req.businessId });
      for (const conv of convs) {
        const msgs = await db('messages').where({ conversation_id: conv.id }).orderBy('created_at', 'asc');
        for (const m of msgs) {
          conversationContext += `${m.role}: ${m.content}\n`;
        }
      }
    }

    const toneInstruction = tone || 'professional and friendly';
    const langInstruction = language === 'am' ? 'Write the follow-up message in Amharic.' : 'Write in English.';

    const prompt = `Generate a follow-up message for a customer.

Business: ${business.name}
Customer Name: ${lead.name || 'Customer'}
Interest: ${lead.interest || 'General inquiry'}
${conversationContext ? `\nConversation History:\n${conversationContext}` : ''}

Instructions:
- Write a ${toneInstruction} follow-up message
- ${langInstruction}
- Keep it concise and actionable
- Include the business name at the end
- Do not make up any offers or prices not mentioned in the conversation`;

    const result = await generate({
      businessId: req.businessId,
      userId: req.userId,
      type: 'follow_up',
      messages: [{ role: 'user', content: prompt }],
      systemPrompt: 'You are a professional business communication assistant. Generate follow-up messages for businesses to send to their customers.',
    });
    if (result.status !== 'ok') return sendAIFailure(res, result);

    return res.json({ success: true, data: { message: result.content } });
  } catch (err) {
    console.error('Follow-up error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/ai/generate-promotion ──────────────
router.post('/generate-promotion', authenticate, resolveBusiness, async (req, res) => {
  try {
    const { product_id, details, platform } = req.body;
    if (String(details || '').length > 2000 || String(platform || '').length > 100) {
      return res.status(422).json({ success: false, error: 'Details must be at most 2000 characters' });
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
    if (result.status !== 'ok') return sendAIFailure(res, result);

    return res.json({ success: true, data: { message: result.content } });
  } catch (err) {
    console.error('Promotion error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/ai/summarize ───────────────────────
router.post('/summarize', authenticate, resolveBusiness, [
  body('conversation_id')
    .notEmpty().withMessage('Conversation ID is required')
    .isUUID().withMessage('Invalid conversation ID'),
  handleValidation,
], async (req, res) => {
  try {
    const { conversation_id } = req.body;

    const conv = await db('conversations').where({ id: conversation_id, business_id: req.businessId }).first();
    if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });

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
    if (result.status !== 'ok') return sendAIFailure(res, result);

    return res.json({ success: true, data: { summary: result.content } });
  } catch (err) {
    console.error('Summarize error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/ai/write-reply ─────────────────────
router.post('/write-reply', authenticate, resolveBusiness, [
  body('customer_message')
    .trim()
    .notEmpty().withMessage('Customer message is required')
    .isLength({ max: 4000 }).withMessage('Message is too long (max 4000 characters)'),
  body('tone').optional().trim().isLength({ max: 50 }).withMessage('Invalid tone'),
  handleValidation,
], async (req, res) => {
  try {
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
    if (result.status !== 'ok') return sendAIFailure(res, result);

    return res.json({ success: true, data: { reply: result.content } });
  } catch (err) {
    console.error('Write reply error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

/**
 * Build data context for analytics-type questions.
 * Avoids calling LLM for questions that can be answered with SQL.
 */
async function buildDataContext(businessId, message) {
  const lower = message.toLowerCase();
  let context = '';

  // Keywords that suggest data questions
  const dataKeywords = ['how many', 'lead', 'appointment', 'customer', 'today', 'this week', 'follow', 'conversation'];
  const isDataQuestion = dataKeywords.some(k => lower.includes(k));
  if (!isDataQuestion) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  if (lower.includes('lead')) {
    const [{ count: todayLeads }] = await db('leads').where({ business_id: businessId }).where('created_at', '>=', today).count('id as count');
    const [{ count: totalLeads }] = await db('leads').where({ business_id: businessId }).count('id as count');
    const newLeads = await db('leads').where({ business_id: businessId, status: 'new' }).count('id as count');
    context += `Leads today: ${todayLeads}\nTotal leads: ${totalLeads}\nLeads needing follow-up (status: new): ${newLeads[0].count}\n`;
  }

  if (lower.includes('appointment')) {
    const [{ count: upcomingApts }] = await db('appointments')
      .where({ business_id: businessId })
      .where('date', '>=', today.toISOString().split('T')[0])
      .count('id as count');
    context += `Upcoming appointments: ${upcomingApts}\n`;
  }

  if (lower.includes('conversation')) {
    const [{ count: todayConvs }] = await activeConversations(businessId, today).countDistinct('c.id as count');
    context += `Conversations today: ${todayConvs}\n`;
  }

  if (lower.includes('customer')) {
    const [{ count: totalCustomers }] = await db('customers').where({ business_id: businessId }).count('id as count');
    context += `Total customers: ${totalCustomers}\n`;
  }

  return context || null;
}

module.exports = router;
