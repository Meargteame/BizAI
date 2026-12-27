const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam } = require('../lib/tenant');

const router = express.Router();
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/faqs ────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const faqs = await db('faqs').where({ business_id: req.businessId }).orderBy('sort_order', 'asc');
    return res.json({ success: true, data: faqs });
  } catch (err) {
    console.error('Get FAQs error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/faqs ───────────────────────────────
router.post('/', async (req, res) => {
  try {
    const { question, answer, sort_order } = req.body;
    if (!question || !answer) {
      return res.status(422).json({ success: false, error: 'Question and answer are required' });
    }
    const [faq] = await db('faqs')
      .insert({ business_id: req.businessId, question, answer, sort_order: sort_order || 0 })
      .returning('*');
    return res.status(201).json({ success: true, data: faq });
  } catch (err) {
    console.error('Create FAQ error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/faqs/:id ────────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const faq = await db('faqs').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!faq) return res.status(404).json({ success: false, error: 'FAQ not found' });

    const { question, answer, sort_order } = req.body;
    const updates = { updated_at: new Date() };
    if (question !== undefined) updates.question = question;
    if (answer !== undefined) updates.answer = answer;
    if (sort_order !== undefined) updates.sort_order = sort_order;

    await db('faqs').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('faqs').where({ id: req.params.id, business_id: req.businessId }).first();
    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update FAQ error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/faqs/:id ─────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const faq = await db('faqs').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!faq) return res.status(404).json({ success: false, error: 'FAQ not found' });

    await db('faqs').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'FAQ deleted' });
  } catch (err) {
    console.error('Delete FAQ error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
