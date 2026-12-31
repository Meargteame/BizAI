import PreviewReminder from '@/components/PreviewReminder';
import { AuthProvider } from '@/contexts/AuthContext';
import { HIDE_FOR_OWNERS } from '@/lib/hideForOwners';
import '@/styles/bizai.css';
import '@/styles/landing.css';
import '@/styles/auth.css';
import '@/styles/onboarding.css';
import '@/styles/chat.css';

export const metadata = {
  title: 'Sellumi.ai — AI Sales Assistant for Telegram Shops',
  description: 'Sellumi.ai answers your customers in Amharic and English from your own price list, on Telegram and the web, and calls you when a buyer needs you.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Inter Tight, and Noto Sans Ethiopic for Amharic */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Noto+Sans+Ethiopic:wght@400;600;700&display=swap" />
        <script dangerouslySetInnerHTML={{ __html: HIDE_FOR_OWNERS }} />
      </head>
      <body>
        <AuthProvider>
          <PreviewReminder />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
