import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Micro Notes Maker — AI A4 PDF Studio',
  description:
    'Convert examination questions, answers, and study PDFs into crisp, print-ready A4 Micro Notes, vector PDFs, and Ultra-HD PNGs.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-100 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
