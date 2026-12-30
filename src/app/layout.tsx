import type { Metadata, Viewport } from 'next';
import { Baskervville, Hanken_Grotesk } from 'next/font/google';
import { AppShell } from '@/components/shell/AppShell';
import { BRAND } from '@/config/brand';
import { buildRootRobotsMetadata, resolveSiteUrl } from '@/domain/env';
import './globals.css';

const baskervville = Baskervville({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-baskervville',
  display: 'swap',
});

const hankenGrotesk = Hanken_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hanken-grotesk',
  display: 'swap',
});

export function generateMetadata(): Metadata {
  const robots = buildRootRobotsMetadata();
  return {
    metadataBase: resolveSiteUrl(),
    title: {
      default: `${BRAND.name} — ${BRAND.tagline}`,
      template: `%s · ${BRAND.name}`,
    },
    description: BRAND.description,
    manifest: '/manifest.webmanifest',
    icons: {
      icon: [
        { url: '/icons/icon.svg', type: 'image/svg+xml' },
        { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      ],
      apple: '/icons/icon-192.png',
    },
    ...(robots ? { robots } : {}),
  };
}

export const viewport: Viewport = {
  themeColor: '#F7F6F3',
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${baskervville.variable} ${hankenGrotesk.variable}`}>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
