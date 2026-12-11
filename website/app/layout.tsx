import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Backdrop from '@/components/Backdrop';
import Nav from '@/components/Nav';
import Footer from '@/components/Footer';
import Effects from '@/components/Effects';
import JsonLd from '@/components/JsonLd';
import { SITE, SITE_URL } from '@/lib/site';
import './globals.css';

const inter = Inter({ subsets: ['latin', 'vietnamese'], weight: ['400', '500', '600', '700'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `Specwing Studio — ${SITE.tagline.replace(/\.$/, '')}`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: SITE.keywords,
  authors: [{ name: SITE.name, url: SITE_URL }],
  creator: SITE.name,
  category: 'technology',
  alternates: { canonical: '/' },
  icons: { icon: [{ url: '/assets/mark.svg', type: 'image/svg+xml' }, { url: '/assets/icon-192.png', sizes: '192x192' }], apple: '/assets/apple-touch-icon.png' },
  manifest: '/manifest.webmanifest',
  openGraph: {
    type: 'website',
    siteName: SITE.name,
    url: '/',
    title: `Specwing Studio — ${SITE.tagline}`,
    description: 'Tell one manager what you need. Your AI team does the work, on your own computer.',
    images: [{ url: '/assets/og.jpg', width: 1200, height: 630, alt: 'Specwing' }],
    locale: 'en_US'
  },
  twitter: {
    card: 'summary_large_image',
    title: `Specwing Studio — ${SITE.tagline}`,
    description: 'Tell one manager what you need. Your AI team does the work, on your own computer.',
    images: ['/assets/og.jpg']
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-video-preview': -1, 'max-snippet': -1 } },
  formatDetection: { telephone: false, email: false, address: false }
};

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#F4F3FB' }, { media: '(prefers-color-scheme: dark)', color: '#121120' }],
  colorScheme: 'light dark'
};

// Runs before first paint so the page never flashes the wrong theme: the visitor's choice, else their system setting.
const themeScript = `try{var t=localStorage.getItem('sw-theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}`;

const org = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE.name,
  url: SITE_URL,
  logo: `${SITE_URL}/assets/icon-512.png`
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <JsonLd data={org} />
        <a className="skip" href="#main">Skip to content</a>
        <Backdrop />
        <Nav />
        <main id="main">{children}</main>
        <Footer />
        <Effects />
      </body>
    </html>
  );
}
