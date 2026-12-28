import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { buildBusinessContext, searchKnowledge, buildSystemPrompt, generate, loadHistory } from '#server/services/ai.js';
import { aiFailure, aiLimit, buildDataContext } from '#server/services/copilot.js';
import * as check from '#server/validate.js';

// Business owner AI assistant
export const POST = route(aiLimit, member, check.fields({
  message: check.text({ max: 4000 }, 'Message is required', 'Message is too long (max 4000 characters)'),
  conversation_id: (value) => (value ? check.uuid('conversation ID')(value) : undefined),
}), async (req) => {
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
      return fail(404, 'Conversation not found');
    }

    conversationMessages = await loadHistory(convId, 20);
  }

  conversationMessages.push({ role: 'user', content: message });

  const result = await generate({
    businessId: req.businessId, userId: req.userId, type: 'chat', messages: conversationMessages, systemPrompt,
  });
  if (result.status !== 'ok') return aiFailure(result);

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

  return ok({
    message: result.content,
    conversation_id: convId,
  });
}, 'Something went wrong with the AI assistant');
