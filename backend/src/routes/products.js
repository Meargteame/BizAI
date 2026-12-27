const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam } = require('../lib/tenant');

const router = express.Router();

// All routes require auth + business
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/products ────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { category, available, search } = req.query;
    let query = db('products').where({ business_id: req.businessId }).orderBy('created_at', 'desc');

    if (category) query = query.where({ category });
    if (available === 'true') query = query.where({ is_available: true });
    if (available === 'false') query = query.where({ is_available: false });
    if (search) query = query.where('name', 'ilike', `%${search}%`);

    const products = await query;
    return res.json({ success: true, data: products });
  } catch (err) {
    console.error('Get products error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/products/:id ────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!product) return res.status(404).json({ success: false, error: 'Product not found' });
    return res.json({ success: true, data: product });
  } catch (err) {
    console.error('Get product error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/products ───────────────────────────
router.post('/', async (req, res) => {
  try {
    const { name, description, category, price, currency, is_available, image_url, notes } = req.body;
    if (!name) return res.status(422).json({ success: false, error: 'Product name is required' });

    const [product] = await db('products')
      .insert({
        business_id: req.businessId,
        name: name.trim(),
        description: description || null,
        category: category || null,
        price: price != null ? price : null,
        currency: currency || req.business.currency || 'ETB',
        is_available: is_available !== false,
        image_url: image_url || null,
        notes: notes || null,
      })
      .returning('*');

    return res.status(201).json({ success: true, data: product });
  } catch (err) {
    console.error('Create product error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong while saving the product' });
  }
});

// ── PUT /api/products/:id ────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!product) return res.status(404).json({ success: false, error: 'Product not found' });

    const { name, description, category, price, currency, is_available, image_url, notes } = req.body;
    const updates = { updated_at: new Date() };
    if (name !== undefined) updates.name = name.trim();
    if (description !== undefined) updates.description = description;
    if (category !== undefined) updates.category = category;
    if (price !== undefined) updates.price = price;
    if (currency !== undefined) updates.currency = currency;
    if (is_available !== undefined) updates.is_available = is_available;
    if (image_url !== undefined) updates.image_url = image_url;
    if (notes !== undefined) updates.notes = notes;

    await db('products').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();

    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update product error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/products/:id ─────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!product) return res.status(404).json({ success: false, error: 'Product not found' });

    await db('products').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'Product deleted' });
  } catch (err) {
    console.error('Delete product error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
