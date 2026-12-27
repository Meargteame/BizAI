const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');
const { uuidParam, findForeignReference } = require('../lib/tenant');

const { isValidDate, isValidTime } = require('../lib/booking');

const router = express.Router();

/** Returns an error message for a badly formatted date or time, or null. */
function findFormatError({ date, start_time, end_time }) {
  if (date !== undefined && !isValidDate(date)) return 'Date must be a valid YYYY-MM-DD date';
  for (const time of [start_time, end_time]) {
    if (time && !isValidTime(time)) return 'Time must be in HH:MM format';
  }
  return null;
}
router.use(authenticate, resolveBusiness);
router.param('id', uuidParam);

// ── GET /api/appointments ────────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, date, from, to } = req.query;
    let query = db('appointments').where({ business_id: req.businessId }).orderBy('date', 'asc').orderBy('start_time', 'asc');

    if (status) query = query.where({ status });
    if (date) query = query.where({ date });
    if (from) query = query.where('date', '>=', from);
    if (to) query = query.where('date', '<=', to);

    const appointments = await query;
    return res.json({ success: true, data: appointments });
  } catch (err) {
    console.error('Get appointments error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── GET /api/appointments/:id ────────────────────
router.get('/:id', async (req, res) => {
  try {
    const apt = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!apt) return res.status(404).json({ success: false, error: 'Appointment not found' });

    if (apt.customer_id) {
      apt.customer = await db('customers').where({ id: apt.customer_id, business_id: req.businessId }).first();
    }
    return res.json({ success: true, data: apt });
  } catch (err) {
    console.error('Get appointment error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── POST /api/appointments ───────────────────────
router.post('/', async (req, res) => {
  try {
    const { customer_id, service, date, start_time, end_time, status, notes, customer_name, customer_phone } = req.body;
    if (!date) return res.status(422).json({ success: false, error: 'Date is required' });

    const refError = await findForeignReference(req.businessId, { customer_id });
    if (refError) return res.status(404).json({ success: false, error: refError });

    const formatError = findFormatError({ date, start_time, end_time });
    if (formatError) return res.status(422).json({ success: false, error: formatError });

    // Validate date is not in the past
    const appointmentDate = new Date(date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (appointmentDate < today) {
      return res.status(422).json({ success: false, error: 'Cannot create appointment in the past' });
    }

    const [apt] = await db('appointments')
      .insert({
        business_id: req.businessId,
        customer_id: customer_id || null,
        service: service || null,
        date,
        start_time: start_time || null,
        end_time: end_time || null,
        status: status || 'pending',
        notes: notes || null,
        customer_name: customer_name || null,
        customer_phone: customer_phone || null,
      })
      .returning('*');

    // Track analytics
    await db('analytics_events').insert({
      business_id: req.businessId,
      event_type: 'appointment_created',
      event_data: JSON.stringify({ appointment_id: apt.id, service: apt.service }),
    });

    return res.status(201).json({ success: true, data: apt });
  } catch (err) {
    console.error('Create appointment error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── PUT /api/appointments/:id ────────────────────
router.put('/:id', async (req, res) => {
  try {
    const apt = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!apt) return res.status(404).json({ success: false, error: 'Appointment not found' });

    const { customer_id, service, date, start_time, end_time, status, notes, customer_name, customer_phone } = req.body;
    const refError = await findForeignReference(req.businessId, { customer_id });
    if (refError) return res.status(404).json({ success: false, error: refError });

    const formatError = findFormatError({ date, start_time, end_time });
    if (formatError) return res.status(422).json({ success: false, error: formatError });

    const updates = { updated_at: new Date() };
    if (customer_id !== undefined) updates.customer_id = customer_id;
    if (service !== undefined) updates.service = service;
    if (date !== undefined) updates.date = date;
    if (start_time !== undefined) updates.start_time = start_time || null;
    if (end_time !== undefined) updates.end_time = end_time || null;
    if (status !== undefined) updates.status = status;
    if (notes !== undefined) updates.notes = notes;
    if (customer_name !== undefined) updates.customer_name = customer_name;
    if (customer_phone !== undefined) updates.customer_phone = customer_phone;

    await db('appointments').where({ id: req.params.id, business_id: req.businessId }).update(updates);
    const updated = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();

    return res.json({ success: true, data: updated });
  } catch (err) {
    console.error('Update appointment error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

// ── DELETE /api/appointments/:id ─────────────────
router.delete('/:id', async (req, res) => {
  try {
    const apt = await db('appointments').where({ id: req.params.id, business_id: req.businessId }).first();
    if (!apt) return res.status(404).json({ success: false, error: 'Appointment not found' });

    await db('appointments').where({ id: req.params.id, business_id: req.businessId }).del();
    return res.json({ success: true, message: 'Appointment deleted' });
  } catch (err) {
    console.error('Delete appointment error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong' });
  }
});

module.exports = router;
