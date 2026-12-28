import db from '#server/db/connection.js';
import { member, signedIn } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { DRAFT_CHANNELS } from '#server/services/drafts.js';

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

// Create a business (onboarding step 1)
export const POST = route(signedIn, async (req) => {
  // Check if user already has a business
  const existing = await db('business_members').where({ user_id: req.userId }).first();
  if (existing) {
    return fail(409, 'You already have a business');
  }

  const { name, business_type, description, location, phone, email, website, opening_hours, currency } = req.body;
  if (!name) {
    return fail(422, 'Business name is required');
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

  return ok(business, 201);
}, 'Something went wrong while creating your business');

export const GET = route(member, (req) => {
  return ok(req.business);
});

export const PUT = route(member, async (req) => {
  const {
    name, business_type, description, location, phone, email, website,
    opening_hours, currency, onboarding_completed,
    ai_tone, ai_language_preference, ai_can_capture_leads, ai_can_create_appointments, ai_draft_channels,
  } = req.body;
  if (ai_draft_channels !== undefined && !(Array.isArray(ai_draft_channels) && ai_draft_channels.every((c) => DRAFT_CHANNELS.includes(c)))) {
    return fail(422, `Drafts are possible for: ${DRAFT_CHANNELS.join(', ')}`);
  }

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

  if (ai_draft_channels !== undefined) updates.ai_draft_channels = [...new Set(ai_draft_channels)];

  updates.updated_at = new Date();

  await db('businesses').where({ id: req.businessId }).update(updates);
  const business = await db('businesses').where({ id: req.businessId }).first();

  return ok(business);
}, 'Something went wrong while updating your business');
