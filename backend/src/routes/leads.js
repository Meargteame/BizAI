const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam, findForeignReference } = require('../lib/tenant');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/leads ───────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, search } = req.query;
    let query = db('leads').where({ business_id: req.businessId }).orderBy('created_at', 'desc');
    if (status) query = query.where({ status });
    if (search) {
      query = query.where(function () {
        this.where('name', 'ilike', `%${search}%`)
          .orWhere('interest', 'ilike', `%${search}%`)
          .orWhere('email', 'ilike', `%${search}%`)
          .orWhere('phone', 'ilike', `%${search}%`);
      });
    }
    const leads = await query;
    return res.json({ success: true, data: leads });
  } catch (err) {
    console.error('Get leads error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/leads/:id ───────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const lead = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });

    // Get conversation history if linked
    let conversations = [];
    if (lead.customer_id) {
      conversations = await db('conversations')
        .where({ customer_id: lead.customer_id, business_id: req.businessId })
        .orderBy('created_at', 'desc');
    }

    return res.json({ success: true, data: { ...lead, conversations } });
  } catch (err) {
    console.error('Get lead error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/leads ──────────────────────────────
router.post('/', async (req, res) => {
  try {
    const { name, phone, email, source, interest, status, notes, customer_id } = req.body;
    if (!name) return res.status(422).json({ success: false, error: 'Lead name is required' });

    const refError = await findForeignReference(req.businessId, { customer_id });
    if (refError) return res.status(404).json({ success: false, error: refError });

    const [lead] = await db('leads')
      .insert({
        business_id: req.businessId,
        customer_id: customer_id || null,
        name,
        phone: phone || null,
        email: email || null,
        source: source || 'manual',
        interest: interest || null,
        status: status || 'new',
        notes: notes || null,
      })
      .returning('*');

    // Track analytics event
    await db('analytics_events').insert({
      business_id: req.businessId,
      event_type: 'lead_created',
      event_data: JSON.stringify({ lead_id: lead.id, source: lead.source }),
    });

    return res.status(201).json({ success: true, data: lead });
  } catch (err) {
    console.error('Create lead error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/leads/:id ───────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const lead = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });

    const { name, phone, email, source, interest, status, notes, customer_id } = req.body;
    const refError = await findForeignReference(req.businessId, { customer_id });
    if (refError) return res.status(404).json({ success: false, error: refError });

    const updates = { updated_at: new Date() };
    if (name !== undefined) updates.name = name;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (source !== undefined) updates.source = source;
    if (interest !== undefined) updates.interest = interest;
    if (status !== undefined) updates.status = status;
    if (notes !== undefined) updates.notes = notes;
    if (customer_id !== undefined) updates.customer_id = customer_id;

    await db('leads').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();

    // Track status change
    if (status && status !== lead.status) {
      await db('analytics_events').insert({
        business_id: req.businessId,
        event_type: 'lead_status_changed',
        event_data: JSON.stringify({ lead_id: lead.id, from: lead.status, to: status }),
      });
    }

    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update lead error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/leads/:id ────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const lead = await db('leads').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!lead) return res.status(404).json({ success: false, error: 'Lead not found' });

    await db('leads').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'Lead deleted' });
  } catch (err) {
    console.error('Delete lead error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
