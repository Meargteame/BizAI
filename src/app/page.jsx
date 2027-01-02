import { connection } from 'next/server';
import Home from '@/components/Home';
import JsonLd from '@/components/JsonLd';
import config from '#server/config.js';

export async function generateMetadata() {
  // A build that does not know the public address leaves this page to be made when it is asked for
  if (!config.publicUrl) await connection();
  return { alternates: { canonical: '/' } };
}

export default function HomePage() {
  const url = config.appUrl;
  return (
    <>
      <JsonLd data={{ '@graph': [
        { '@type': 'Organization', name: 'Sellumi.ai', url, logo: `${url}/icon-512.png` },
        { '@type': 'WebSite', name: 'Sellumi.ai', url },
        { '@type': 'SoftwareApplication', name: 'Sellumi.ai', url, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: ['en', 'am'], description: 'Answers a shop’s customers in Amharic and English from its own price list, on Telegram and the web.' },
      ] }} />
      <Home />
    </>
  );
}
