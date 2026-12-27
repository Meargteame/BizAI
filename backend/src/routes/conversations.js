const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam, findForeignReference } = require('../lib/tenant');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/conversations ───────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, channel } = req.query;
    let query = db('conversations')
      .where({ business_id: req.businessId })
      .orderBy('updated_at', 'desc');
    if (status) query = query.where({ status });
    if (channel) query = query.where({ channel });

    const conversations = await query;

    // Attach last message and customer name for each
    for (const conv of conversations) {
      const lastMsg = await db('messages')
        .where({ conversation_id: conv.id })
        .orderBy('created_at', 'desc')
        .first();
      conv.last_message = lastMsg || null;

      if (conv.customer_id) {
        const customer = await db('customers').where({ id: conv.customer_id, business_id: req.businessId }).first();
        conv.customer_name = customer ? customer.name : null;
      }
    }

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

    return res.json({ success: true, data: conv });
  } catch (err) {
    console.error('Get conversation error:', err);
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
