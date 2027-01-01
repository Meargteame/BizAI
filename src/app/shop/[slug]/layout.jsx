import '@/styles/shop.css';
import '@/styles/shop-looks.css';

/** The Mini App shop is opened from a chat in Telegram, so search engines leave it alone. */
export const metadata = {
  title: 'Shop',
  robots: { index: false, follow: false },
};

export default function ShopLayout({ children }) {
  return children;
}
