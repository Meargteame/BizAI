const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam } = require('../lib/tenant');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/customers ───────────────────────────
router.get('/', async (req, res) => {
  try {
    const { search } = req.query;
    let query = db('customers').where({ business_id: req.businessId }).orderBy('created_at', 'desc');
    if (search) {
      query = query.where(function () {
        this.where('name', 'ilike', `%${search}%`)
          .orWhere('email', 'ilike', `%${search}%`)
          .orWhere('phone', 'ilike', `%${search}%`);
      });
    }
    const customers = await query;
    return res.json({ success: true, data: customers });
  } catch (err) {
    console.error('Get customers error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/customers/:id ───────────────────────
router.get('/:id', async (req, res) => {
  try {
    const customer = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    // Include related data
    const leads = await db('leads').where({ customer_id: customer.id, business_id: req.businessId });
    const appointments = await db('appointments').where({ customer_id: customer.id, business_id: req.businessId });

    return res.json({ success: true, data: { ...customer, leads, appointments } });
  } catch (err) {
    console.error('Get customer error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/customers ──────────────────────────
router.post('/', async (req, res) => {
  try {
    const { name, phone, email, notes } = req.body;
    if (!name) return res.status(422).json({ success: false, error: 'Customer name is required' });

    const [customer] = await db('customers')
      .insert({ business_id: req.businessId, name, phone: phone || null, email: email || null, notes: notes || null })
      .returning('*');
    return res.status(201).json({ success: true, data: customer });
  } catch (err) {
    console.error('Create customer error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/customers/:id ───────────────────────
router.put('/:id', async (req, res) => {
  try {
    const customer = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    const { name, phone, email, notes } = req.body;
    const updates = { updated_at: new Date() };
    if (name !== undefined) updates.name = name;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (notes !== undefined) updates.notes = notes;

    await db('customers').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update customer error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/customers/:id ────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const customer = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    await db('customers').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'Customer deleted' });
  } catch (err) {
    console.error('Delete customer error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
