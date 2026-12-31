import Link from 'next/link';

export const metadata = { title: 'Page not found — Sellumi.ai' };

export default function NotFound() {
  return (
    <div className="lp ct-state">
      <h1>Page not found</h1>
      <p>This link may be wrong, or the page is no longer here.</p>
      <Link href="/" className="lp-btn lp-btn--blue">Go to Sellumi.ai</Link>
    </div>
  );
}
