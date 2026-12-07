import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { BagDrawer } from '@/components/bag/BagDrawer';
import { BagProvider } from '@/components/bag/BagProvider';
import { SITE } from '@/lib/site';
import './globals.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const serif = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-serif', display: 'swap' });

export const metadata: Metadata = {
  title: { default: SITE.name || 'Ring studio', template: SITE.name ? `%s · ${SITE.name}` : '%s' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f0f0ef',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`} data-tone="light">
      <body>
        <BagProvider>
          {children}
          <BagDrawer />
        </BagProvider>
      </body>
    </html>
  );
}
