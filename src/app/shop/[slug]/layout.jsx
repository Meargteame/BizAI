import '@/styles/shop.css';
import '@/styles/shop-looks.css';
import { cache } from 'react';
import config from '#server/config.js';
import { findBusinessByUsername } from '#server/services/usernames.js';

const findShop = cache((username) => findBusinessByUsername(username).catch(() => null)); // the page itself tells what is wrong

/** The shop's own name in the browser tab, and where the link is shared, such as Telegram. */
export async function generateMetadata({ params }) {
  const shop = await findShop((await params).slug);
  if (!shop) return { robots: { index: false } }; // "not found" is not a page to list
  const title = `${shop.name}`;
  const description = shop.description?.slice(0, 200) || `Ask ${shop.name} about products, prices and opening hours.`;
  return {
    metadataBase: new URL(config.appUrl),
    title,
    description,
    alternates: { canonical: `/shop/${shop.slug}` },
    openGraph: { title, description, siteName: shop.name, type: 'website', url: `/shop/${shop.slug}` },
  };
}

export default function ShopLayout({ children }) {
  return children;
}
