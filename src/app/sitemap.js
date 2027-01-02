import { connection } from 'next/server';
import config from '#server/config.js';
import db from '#server/db/connection.js';

/** The public pages, and the shop page of every shop that has products and is not paused. */
export default async function sitemap() {
  await connection(); // new shops appear without a new build
  const shops = await db('businesses').whereNull('paused_at')
    .whereIn('id', db('products').select('business_id'))
    .orderBy('created_at').limit(49000).select('slug') // one sitemap holds 50,000 addresses
    .catch(() => []); // the other pages are still listed
  return ['', '/register', '/login', '/privacy', '/terms', ...shops.map(({ slug }) => `/shop/${slug}`)]
    .map((path) => ({ url: `${config.appUrl}${path}` }));
}
