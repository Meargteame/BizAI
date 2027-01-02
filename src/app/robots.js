import { connection } from 'next/server';
import config from '#server/config.js';

export default async function robots() {
  await connection(); // the address comes from the server's settings, which a build may not know
  return {
    // The shop pages load their products from /api/public, so search engines need it to see them
    rules: { userAgent: '*', allow: ['/', '/api/public/'], disallow: '/api/' },
    sitemap: `${config.appUrl}/sitemap.xml`,
  };
}
