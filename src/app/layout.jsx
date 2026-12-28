import PreviewReminder from '@/components/PreviewReminder';
import { AuthProvider } from '@/contexts/AuthContext';
import { HIDE_FOR_OWNERS } from '@/lib/hideForOwners';
import '@/styles/bizai.css';
import '@/styles/landing.css';
import '@/styles/auth.css';
import '@/styles/onboarding.css';
import '@/styles/chat.css';

export const metadata = {
  title: 'BizAI — Your AI Business Assistant',
  description: 'BizAI answers your customers day and night in Amharic and English, collects their details and takes appointment requests, on Telegram and the web.',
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
