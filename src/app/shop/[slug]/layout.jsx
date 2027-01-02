import '@/styles/shop.css';
import '@/styles/shop-looks.css';
import { cache } from 'react';
import JsonLd from '@/components/JsonLd';
import config from '#server/config.js';
import db from '#server/db/connection.js';
import { findBusinessByUsername } from '#server/services/usernames.js';

const findShop = cache((username) => findBusinessByUsername(username).catch(() => null)); // the page itself tells what is wrong

const describe = (shop) => shop.description?.slice(0, 200) || `Ask ${shop.name} about products, prices and opening hours.`;

/** The shop's own name in the browser tab, and where the link is shared, such as Telegram. */
export async function generateMetadata({ params }) {
  const shop = await findShop((await params).slug);
  if (!shop) return { robots: { index: false } }; // "not found" is not a page to list
  const title = `${shop.name}`;
  const description = describe(shop);
  // A product's picture stands for the shop. Without one, Sellumi's own is shown.
  const picture = (await db('products').where({ business_id: shop.id }).whereNotNull('image_url').orderBy('created_at', 'desc').first('image_url')
    .catch(() => null))?.image_url;
  const images = [picture || '/opengraph-image.png'];
  return {
    title,
    description,
    alternates: { canonical: `/shop/${shop.slug}` },
    openGraph: { title, description, siteName: shop.name, type: 'website', url: `/shop/${shop.slug}`, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function ShopLayout({ children, params }) {
  const shop = await findShop((await params).slug);
  return (
    <>
      {shop && <JsonLd data={{ '@type': 'Store', name: shop.name, description: describe(shop), url: `${config.appUrl}/shop/${shop.slug}`, address: shop.location || undefined, telephone: shop.phone || undefined }} />}
      {children}
    </>
  );
}
