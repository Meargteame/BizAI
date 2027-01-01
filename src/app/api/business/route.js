import db from '#server/db/connection.js';
import { member, ownerOnly, signedIn } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { readAreas } from '#server/services/delivery.js';
import { DRAFT_CHANNELS } from '#server/services/drafts.js';
import { forOwner } from '#server/services/shopStatus.js';
import { chooseUsername } from '#server/services/usernames.js';
import { isUuid } from '#server/lib/tenant.js';
import { isShopTemplate, MAX_NOTICE, SHOP_DETAILS } from '../../../lib/shopTemplates.js';

const MAX_INFO = 1000; // the AI reads it with every question

const isEmpty = (name) => typeof name !== 'string' || !name.trim();

// Create a business (onboarding step 1)
export const POST = route(signedIn, async (req) => {
  // Check if user already has a business
  const existing = await db('business_members').where({ user_id: req.userId }).first();
  if (existing) {
    return fail(409, 'You already have a business');
  }

  const { name, business_type, description, location, phone, email, website, opening_hours, currency } = req.body;
  if (isEmpty(name)) {
    return fail(422, 'Business name is required');
  }

  const business = await db.transaction(async (trx) => {
    const [created] = await trx('businesses')
      .insert({
        name: name.trim(),
        slug: await chooseUsername(trx, name),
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
    await trx('business_members').insert({ business_id: created.id, user_id: req.userId, role: 'owner' });
    return created;
  });

  return ok(forOwner(business), 201);
}, 'Something went wrong while creating your business');

export const GET = route(member, (req) => {
  return ok(forOwner(req.business));
});

export const PUT = route(member, ownerOnly, async (req) => {
  const {
    name, business_type, description, location, phone, email, website,
    opening_hours, currency, onboarding_completed,
    ai_tone, ai_language_preference, ai_can_capture_leads, ai_can_create_appointments, ai_draft_channels, delivery_info, payment_info, return_info, takes_orders, ai_enabled, weekly_report, shop_template, shop_notice, shop_first_product, shop_hidden, delivery_areas,
  } = req.body;
  if ([delivery_info, payment_info, return_info].some((t) => t !== undefined && t !== null && (typeof t !== 'string' || t.length > MAX_INFO))) {
    return fail(422, `Write at most ${MAX_INFO} characters about delivery, payment and returns`);
  }
  if (ai_draft_channels !== undefined && !(Array.isArray(ai_draft_channels) && ai_draft_channels.every((c) => DRAFT_CHANNELS.includes(c)))) {
    return fail(422, `Drafts are possible for: ${DRAFT_CHANNELS.join(', ')}`);
  }

  if (shop_template !== undefined && !isShopTemplate(shop_template)) return fail(422, 'Choose one of the shop designs');
  const notice = typeof shop_notice === 'string' ? shop_notice.replace(/\s+/g, ' ').trim() : shop_notice;
  if (notice !== undefined && notice !== null && (typeof notice !== 'string' || notice.length > MAX_NOTICE)) return fail(422, `Write at most ${MAX_NOTICE} characters in the message`);
  if (shop_hidden !== undefined && !(Array.isArray(shop_hidden) && shop_hidden.every((id) => SHOP_DETAILS.some((d) => d.id === id)))) {
    return fail(422, `These can be left out: ${SHOP_DETAILS.map((d) => d.id).join(', ')}`);
  }
  if (shop_first_product !== undefined && shop_first_product !== null
    && !(isUuid(shop_first_product) && await db('products').where({ id: shop_first_product, business_id: req.businessId }).first('id'))) {
    return fail(422, 'The product you want to show first is no longer in your list. Choose another one.');
  }
  if (name !== undefined && isEmpty(name)) return fail(422, 'Business name is required');

  const areas = delivery_areas === undefined ? undefined : readAreas(delivery_areas);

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

  if (ai_enabled !== undefined) updates.ai_enabled = ai_enabled === true;
  if (weekly_report !== undefined) updates.weekly_report = weekly_report === true;
  if (shop_template !== undefined) updates.shop_template = shop_template;
  if (notice !== undefined) updates.shop_notice = notice || null;
  if (shop_first_product !== undefined) updates.shop_first_product = shop_first_product;
  if (shop_hidden !== undefined) updates.shop_hidden = [...new Set(shop_hidden)];
  if (areas !== undefined) updates.delivery_areas = JSON.stringify(areas);
  if (takes_orders !== undefined) updates.takes_orders = takes_orders === true;
  if (delivery_info !== undefined) updates.delivery_info = delivery_info?.trim() || null;
  if (payment_info !== undefined) updates.payment_info = payment_info?.trim() || null;
  if (return_info !== undefined) updates.return_info = return_info?.trim() || null;
  if (ai_draft_channels !== undefined) updates.ai_draft_channels = [...new Set(ai_draft_channels)];

  updates.updated_at = new Date();

  await db('businesses').where({ id: req.businessId }).update(updates);
  const business = await db('businesses').where({ id: req.businessId }).first();

  return ok(forOwner(business));
}, 'Something went wrong while updating your business');
