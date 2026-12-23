import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from './providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Heyjinie PM', template: '%s · Heyjinie PM' },
  description: 'Internal project management and engineering operations platform',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8fafc' },
    { media: '(prefers-color-scheme: dark)', color: '#151821' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Browser extensions (password managers, Grammarly, dark mode) add attributes to
    // <html>/<body> before React hydrates; ignore mismatches on these two tags only.
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
