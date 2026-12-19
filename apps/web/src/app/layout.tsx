import type { Metadata, Viewport } from 'next';
import { Archivo, Instrument_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const archivo = Archivo({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const instrument = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Intervallwerk — Your intervals, in gear.',
    template: '%s · Intervallwerk',
  },
  description:
    'Intervallwerk is a self-hosted, recovery-aware AI endurance coach for Intervals.icu: plans up to 16 weeks ahead, weather-smart adjustments and manual approval before anything reaches your calendar.',
  applicationName: 'Intervallwerk',
  authors: [{ name: 'Intervallwerk contributors' }],
  keywords: ['Intervallwerk', 'Intervals.icu', 'endurance coaching', 'cycling', 'self-hosted', 'training plan'],
};

export const viewport: Viewport = {
  themeColor: '#F3F0E8',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${instrument.variable} ${jetbrains.variable}`}>
      <body>{children}</body>
    </html>
  );
}
