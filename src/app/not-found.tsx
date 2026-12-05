import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';

export const metadata: Metadata = {
  title: 'Page Not Found – Apna Micro',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <PublicSiteChrome>
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-5">
        <div className="inline-flex items-center justify-center p-4 rounded-2xl bg-white border border-[#E5E5E5] shadow-xs mx-auto">
          <BrandMark variant="symbol" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#E31E24]">404 Error</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#111111]">
            Page Not Found
          </h1>
          <p className="text-sm text-[#525252]">
            The Apna Micro project or page you requested does not exist or may have been moved.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E31E24] text-white text-sm font-bold hover:bg-[#C8191E] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Apna Micro Studio
          </Link>
          <Link
            href="/features/"
            className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[#D4D4D4] bg-white text-[#111111] text-sm font-bold hover:bg-[#F5F5F5] transition-colors"
          >
            View Features
          </Link>
        </div>
      </div>
    </PublicSiteChrome>
  );
}
