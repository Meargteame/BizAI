const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam } = require('../lib/tenant');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/policies ────────────────────────────
router.get('/', async (req, res) => {
  try {
    const policies = await db('business_policies').where({ business_id: req.businessId }).orderBy('created_at', 'desc');
    return res.json({ success: true, data: policies });
  } catch (err) {
    console.error('Get policies error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/policies ───────────────────────────
router.post('/', async (req, res) => {
  try {
    const { title, content, policy_type } = req.body;
    if (!title || !content) {
      return res.status(422).json({ success: false, error: 'Title and content are required' });
    }
    const [policy] = await db('business_policies')
      .insert({ business_id: req.businessId, title, content, policy_type: policy_type || null })
      .returning('*');
    return res.status(201).json({ success: true, data: policy });
  } catch (err) {
    console.error('Create policy error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/policies/:id ────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const policy = await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!policy) return res.status(404).json({ success: false, error: 'Policy not found' });

    const { title, content, policy_type } = req.body;
    const updates = { updated_at: new Date() };
    if (title !== undefined) updates.title = title;
    if (content !== undefined) updates.content = content;
    if (policy_type !== undefined) updates.policy_type = policy_type;

    await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).first();
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update policy error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/policies/:id ─────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const policy = await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!policy) return res.status(404).json({ success: false, error: 'Policy not found' });

    await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'Policy deleted' });
  } catch (err) {
    console.error('Delete policy error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
