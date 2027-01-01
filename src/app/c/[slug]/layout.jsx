/** Only the website widget shows this page, so search engines leave it alone. */
export const metadata = {
  title: 'Chat',
  robots: { index: false, follow: false },
};

export default function ChatLayout({ children }) {
  return children;
}
