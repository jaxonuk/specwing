import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import Backdrop from '@/components/Backdrop';
import './globals.css';

const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-inter', display: 'swap' });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Specwing — From ticket to tested pull request',
  description: 'Specwing is a desktop app that takes a ticket, writes acceptance criteria, works in an isolated worktree, runs your real checks, repairs what fails and hands back a tested change.',
  icons: { icon: '/assets/mark.svg' },
  openGraph: {
    title: 'Specwing — From ticket to tested pull request',
    description: 'Assign the ticket. Get back a tested change.',
    images: ['/assets/og.jpg'],
    type: 'website'
  },
  twitter: { card: 'summary_large_image', images: ['/assets/og.jpg'] }
};

export const viewport: Viewport = { themeColor: '#0D0F13' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Backdrop />
        {children}
      </body>
    </html>
  );
}
