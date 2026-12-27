const express = require('express');
const db = require('../db/connection');
const { authenticate, resolveBusiness } = require('../middleware/auth');

const router = express.Router();

/**
 * Generate a URL-friendly slug from a business name.
 */
function generateSlug(name) {
  let slug = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
  // Append random suffix for uniqueness
  const suffix = Math.random().toString(36).substring(2, 8);
  return `${slug}-${suffix}`;
}

// ── POST /api/business ───────────────────────────
// Create a business (onboarding step 1)
router.post('/', authenticate, async (req, res) => {
  try {
    // Check if user already has a business
    const existing = await db('business_members').where({ user_id: req.userId }).first();
    if (existing) {
      return res.status(409).json({ success: false, error: 'You already have a business' });
    }

    const { name, business_type, description, location, phone, email, website, opening_hours, currency } = req.body;
    if (!name) {
      return res.status(422).json({ success: false, error: 'Business name is required' });
    }

    const slug = generateSlug(name);

    const [business] = await db('businesses')
      .insert({
        name: name.trim(),
        slug,
        business_type: business_type || null,
        description: description || null,
        location: location || null,
        phone: phone || null,
        email: email || null,
        website: website || null,
        opening_hours: opening_hours || null,
        currency: currency || 'ETB',
      })
      .returning('*');

    // Create membership
    await db('business_members').insert({
      business_id: business.id,
      user_id: req.userId,
      role: 'owner',
    });

    return res.status(201).json({ success: true, data: business });
  } catch (err) {
    console.error('Create business error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong while creating your business' });
  }
});

// ── GET /api/business ────────────────────────────
router.get('/', authenticate, resolveBusiness, async (req, res) => {
  return res.json({ success: true, data: req.business });
});

// ── PUT /api/business ────────────────────────────
router.put('/', authenticate, resolveBusiness, async (req, res) => {
  try {
    const {
      name, business_type, description, location, phone, email, website,
      opening_hours, currency, onboarding_completed,
      ai_tone, ai_language_preference, ai_can_capture_leads, ai_can_create_appointments,
    } = req.body;

    const updates = {};
    if (name !== undefined) updates.name = name.trim();
    if (business_type !== undefined) updates.business_type = business_type;
    if (description !== undefined) updates.description = description;
    if (location !== undefined) updates.location = location;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (website !== undefined) updates.website = website;
    if (opening_hours !== undefined) updates.opening_hours = JSON.stringify(opening_hours);
    if (currency !== undefined) updates.currency = currency;
    if (onboarding_completed !== undefined) updates.onboarding_completed = onboarding_completed;
    if (ai_tone !== undefined) updates.ai_tone = ai_tone;
    if (ai_language_preference !== undefined) updates.ai_language_preference = ai_language_preference;
    if (ai_can_capture_leads !== undefined) updates.ai_can_capture_leads = ai_can_capture_leads;
    if (ai_can_create_appointments !== undefined) updates.ai_can_create_appointments = ai_can_create_appointments;

    updates.updated_at = new Date();

    await db('businesses').where({ id: req.businessId }).update(updates);
    const business = await db('businesses').where({ id: req.businessId }).first();

    return res.json({ success: true, data: business });
  } catch (err) {
    console.error('Update business error:', err);
    return res.status(500).json({ success: false, error: 'Something went wrong while updating your business' });
  }
});

module.exports = router;
