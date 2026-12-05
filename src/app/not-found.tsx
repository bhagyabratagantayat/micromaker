import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, FileSearch } from 'lucide-react';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';

export const metadata: Metadata = {
  title: 'Page Not Found – Apna Micro',
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <PublicSiteChrome>
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
          <FileSearch className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">404 Error</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            Page Not Found
          </h1>
          <p className="text-sm text-slate-600">
            The Apna Micro project or page you requested does not exist or may have been removed.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-bold hover:bg-blue-800"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Apna Micro Studio
          </Link>
          <Link
            href="/features"
            className="inline-flex items-center px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50"
          >
            View Features
          </Link>
        </div>
      </div>
    </PublicSiteChrome>
  );
}
