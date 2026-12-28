import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { isAIEnabled } from '#server/services/ai.js';
import { publicLimit } from '#server/lib/publicApi.js';

// Get public business profile, catalog, FAQs, policies
export const GET = route(publicLimit, async (req) => {
  const business = await db('businesses')
    .where({ slug: req.params.slug })
    .select('id', 'name', 'slug', 'business_type', 'description', 'location', 'phone', 'email', 'website', 'opening_hours', 'currency', 'ai_tone', 'ai_can_capture_leads', 'ai_can_create_appointments')
    .first();

  if (!business) {
    return fail(404, 'Business not found');
  }

  const products = await db('products')
    .where({ business_id: business.id, is_available: true })
    .select('id', 'name', 'description', 'category', 'price', 'currency', 'image_url')
    .orderBy('name', 'asc');

  const faqs = await db('faqs')
    .where({ business_id: business.id })
    .select('id', 'question', 'answer')
    .orderBy('sort_order', 'asc');

  const policies = await db('business_policies')
    .where({ business_id: business.id })
    .select('id', 'title', 'content', 'policy_type');

  const { id, ...publicBusiness } = business; // the internal ID is not public
  return ok({
    business: publicBusiness,
    ai_enabled: isAIEnabled(),
    products,
    faqs,
    policies,
  });
}, 'Failed to load business profile');
