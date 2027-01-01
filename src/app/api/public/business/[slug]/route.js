import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { isAIEnabled } from '#server/services/ai.js';
import { pageLimit } from '#server/lib/publicApi.js';
import { withPictures } from '#server/services/productImages.js';
import { fewLeft } from '#server/services/stock.js';
import { getConnection } from '#server/services/telegram.js';
import { findBusinessByUsername } from '#server/services/usernames.js';

const PUBLIC = ['name', 'slug', 'business_type', 'description', 'location', 'phone', 'email', 'website', 'opening_hours', 'delivery_info', 'payment_info', 'currency', 'ai_tone', 'ai_can_capture_leads', 'ai_can_create_appointments', 'takes_orders', 'shop_template', 'shop_notice', 'shop_first_product', 'shop_hidden', 'delivery_areas', 'return_info'];

// Get public business profile, catalog, FAQs, policies
export const GET = route(pageLimit, async (req) => {
  const business = await findBusinessByUsername(req.params.slug);

  if (!business) {
    return fail(404, 'Business not found');
  }

  const rows = await db('products')
    .where({ business_id: business.id, is_available: true })
    .select('id', 'name', 'description', 'category', 'price', 'currency', 'image_url', 'stock', 'is_available')
    .orderBy('name', 'asc');

  const options = await db('product_options').where({ business_id: business.id }).orderBy('sort_order')
    .select('id', 'product_id', 'name', 'price', 'is_available', 'stock');
  // `left` is only there when there are few
  const products = (await withPictures(rows)).map(({ stock, is_available, ...product }) => {
    const own = options.filter((o) => o.product_id === product.id).map((o) => ({ id: o.id, name: o.name, price: o.price, is_available: o.is_available, left: fewLeft(o) }));
    return { ...product, left: own.length ? null : fewLeft({ stock, is_available }), options: own };
  });

  const faqs = await db('faqs')
    .where({ business_id: business.id })
    .select('id', 'question', 'answer')
    .orderBy('sort_order', 'asc');

  const policies = await db('business_policies')
    .where({ business_id: business.id })
    .select('id', 'title', 'content', 'policy_type');

  return ok({
    business: Object.fromEntries(PUBLIC.map((key) => [key, business[key]])),
    ai_enabled: isAIEnabled(business),
    telegram_bot: (await getConnection(business.id))?.username || null, // customers can go on there
    products,
    faqs,
    policies,
  });
}, 'Failed to load business profile');
