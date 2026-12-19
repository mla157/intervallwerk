import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Intervals AI Coach',
  description: 'Self-hosted, recovery-aware AI endurance coaching on top of Intervals.icu.',
};

export const viewport: Viewport = {
  themeColor: '#080c11',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
