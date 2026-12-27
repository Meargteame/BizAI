const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam, findForeignReference } = require('../lib/tenant');
const { answerCustomer, pauseEnd } = require('../services/assistant');
const { isAIEnabled, loadHistory } = require('../services/ai');
const telegram = require('../services/telegram');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

const MAX_REPLY_LENGTH = 4000; // Telegram accepts 4096

const lastMessage = (conversationId) => db('messages')
  .where({ conversation_id: conversationId }).orderBy('created_at', 'desc').first('role');

/** Lets the AI answer a question that came in while it was paused. */
async function answerWaitingCustomer(conv) {
  if ((await lastMessage(conv.id))?.role !== 'user' || await findReplyProblem(conv)) return;

  const history = await loadHistory(conv.id, 17);
  const { content: text } = history.pop();
  const business = await db('businesses').where({ id: conv.business_id }).first();
  const answer = await answerCustomer({ business, conversationId: conv.id, history, text, type: 'resumed_chat' });
  // A customer who has been waiting gets a real answer or stays marked as
  // needing a reply. An automatic notice now would only confuse them.
  if (answer.status !== 'ok' || (await lastMessage(conv.id))?.role !== 'user') return;

  let content = answer.content;
  let confirmed = true;
  if (conv.channel === 'telegram') {
    content = telegram.fit(content);
    confirmed = await telegram.sendMessage(conv.business_id, conv.external_chat_id, content);
  }
  await db('messages').insert({ conversation_id: conv.id, role: 'assistant', content, delivery: confirmed ? null : 'unconfirmed' });
}

/** Why the owner cannot write to this customer, or null when they can. */
async function findReplyProblem(conv) {
  if (!conv.is_public) return 'This is not a customer conversation.';
  if (conv.channel === 'web_widget') return null;
  if (conv.channel === 'telegram') {
    if (!conv.external_chat_id) return 'This conversation is a test or was saved before replies were possible.';
    const bot = await telegram.getConnection(conv.business_id);
    return bot?.token ? null : 'Connect your Telegram bot under Integrations to reply here.';
  }
  return 'BizAI cannot send messages on this channel yet.';
}

// ── GET /api/conversations ───────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, channel } = req.query;
    let query = db('conversations')
      .where({ business_id: req.businessId })
      .orderBy('updated_at', 'desc');
    if (status) query = query.where({ status });
    if (channel) query = query.where({ channel });

    // The open inbox asks for this again and again, so it is one query.
    const conversations = await query.select(
      'conversations.*',
      db.raw(`(select cu.name from customers cu
        where cu.id = conversations.customer_id and cu.business_id = conversations.business_id) as customer_name`),
      db.raw(`(select row_to_json(m) from messages m
        where m.conversation_id = conversations.id order by m.created_at desc limit 1) as last_message`)
    );

    return res.json({ success: true, data: conversations });
  } catch (err) {
    console.error('Get conversations error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/conversations/:id ───────────────────
router.get('/:id', async (req, res) => {
  try {
    const conv = await db('conversations')
      .where({ id: req.params.id, business_id: req.businessId })
      .first();
    if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });

    const messages = await db('messages')
      .where({ conversation_id: conv.id })
      .orderBy('created_at', 'asc');
    conv.messages = messages;

    if (conv.customer_id) {
      conv.customer = await db('customers').where({ id: conv.customer_id, business_id: req.businessId }).first();
    }
    if (conv.lead_id) {
      conv.lead = await db('leads').where({ id: conv.lead_id, business_id: req.businessId }).first();
    }

    conv.reply_problem = await findReplyProblem(conv);
    conv.ai_enabled = isAIEnabled();

    return res.json({ success: true, data: conv });
  } catch (err) {
    console.error('Get conversation error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/conversations/:id/reply ────────────
// A message from the owner to the customer. The AI stays quiet afterwards.
router.post('/:id/reply', async (req, res) => {
  try {
    const conv = await db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });

    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    if (!content) return res.status(422).json({ success: false, error: 'Write a message first' });
    if (content.length > MAX_REPLY_LENGTH) {
      return res.status(422).json({ success: false, error: `Message is too long (max ${MAX_REPLY_LENGTH} characters)` });
    }
    const problem = await findReplyProblem(conv);
    if (problem) return res.status(409).json({ success: false, error: problem });

    // Pause first, so the AI cannot speak over the owner while this is sent.
    const row = () => db('conversations').where({ id: conv.id, business_id: req.businessId });
    const ai_paused_until = pauseEnd();
    await row().update({ ai_paused_until });

    let confirmed = true;
    if (conv.channel === 'telegram') {
      try {
        confirmed = await telegram.sendMessage(req.businessId, conv.external_chat_id, content);
      } catch (err) {
        // Undo only our own pause, and not while a customer is waiting: the
        // pause may have held back the AI's answer to them.
        if ((await lastMessage(conv.id))?.role !== 'user') {
          await row().where({ ai_paused_until }).update({ ai_paused_until: conv.ai_paused_until });
        }
        if (err instanceof telegram.UserError) return res.status(err.status).json({ success: false, error: err.message });
        throw err;
      }
    }

    const [message] = await db('messages')
      .insert({ conversation_id: conv.id, role: 'owner', content, delivery: confirmed ? null : 'unconfirmed' })
      .returning('*');
    await row().update({ updated_at: new Date() });
    return res.status(201).json({
      success: true,
      data: {
        message,
        ai_paused_until,
        warning: confirmed ? null : 'Telegram did not confirm this message, so it may or may not have arrived. Check Telegram before sending it again.',
      },
    });
  } catch (err) {
    console.error('Owner reply error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/conversations/:id/ai ────────────────
// Pause the AI in one conversation, or let it answer again
router.put('/:id/ai', async (req, res) => {
  try {
    if (typeof req.body.paused !== 'boolean') {
      return res.status(422).json({ success: false, error: '"paused" must be true or false' });
    }
    const ai_paused_until = req.body.paused ? pauseEnd() : null;
    const [conv] = await db('conversations')
      .where({ id: req.params.id, business_id: req.businessId, is_public: true })
      .update({ ai_paused_until })
      .returning('*');
    if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });
    if (!req.body.paused) await answerWaitingCustomer(conv);
    return res.json({ success: true, data: { ai_paused_until } });
  } catch (err) {
    if (err instanceof telegram.UserError) {
      return res.status(err.status).json({ success: false, error: `The AI is on again, but its answer was not delivered. ${err.message}` });
    }
    console.error('Pause AI error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/conversations ──────────────────────
router.post('/', async (req, res) => {
  try {
    const { title, customer_id, channel } = req.body;
    const refError = await findForeignReference(req.businessId, { customer_id });
    if (refError) return res.status(404).json({ success: false, error: refError });

    const [conv] = await db('conversations')
      .insert({
        business_id: req.businessId,
        title: title || 'New conversation',
        customer_id: customer_id || null,
        channel: channel || 'web',
        is_public: false,
      })
      .returning('*');

    return res.status(201).json({ success: true, data: conv });
  } catch (err) {
    console.error('Create conversation error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/conversations/:id/messages ─────────
router.post('/:id/messages', async (req, res) => {
  try {
    const conv = await db('conversations')
      .where({ id: req.params.id, business_id: req.businessId })
      .first();
    if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });

    const { role, content } = req.body;
    if (!role || !content) {
      return res.status(422).json({ success: false, error: 'Role and content are required' });
    }
    if (!['user', 'assistant'].includes(role)) {
      return res.status(422).json({ success: false, error: 'Role must be "user" or "assistant"' });
    }

    const [message] = await db('messages')
      .insert({ conversation_id: conv.id, role, content })
      .returning('*');

    // Update conversation timestamp
    await db('conversations').where({ id: conv.id, business_id: req.businessId }).update({ updated_at: new Date() });

    return res.status(201).json({ success: true, data: message });
  } catch (err) {
    console.error('Create message error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/conversations/:id ───────────────────
router.put('/:id', async (req, res) => {
  try {
    const conv = await db('conversations')
      .where({ id: req.params.id, business_id: req.businessId })
      .first();
    if (!conv) return res.status(404).json({ success: false, error: 'Conversation not found' });

    const { status, title, lead_id, customer_id } = req.body;
    const refError = await findForeignReference(req.businessId, { customer_id, lead_id });
    if (refError) return res.status(404).json({ success: false, error: refError });

    const updates = { updated_at: new Date() };
    if (status !== undefined) updates.status = status;
    if (title !== undefined) updates.title = title;
    if (lead_id !== undefined) updates.lead_id = lead_id;
    if (customer_id !== undefined) updates.customer_id = customer_id;

    await db('conversations').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update conversation error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
