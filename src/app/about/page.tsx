import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Cpu, Printer } from 'lucide-react';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { buildBreadcrumbJsonLd, buildPublicMetadata } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'About Apna Micro',
  description: 'A4 micro notes maker with server-side AI answers, OCR import, and vector PDF export.',
  path: '/about',
  absoluteTitle: true,
});

export default function AboutPage() {
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'About', path: '/about' },
  ]);

  return (
    <PublicSiteChrome>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-5">
        <header className="p-5 sm:p-6 rounded-3xl bg-white border border-[#E5E5E5] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-3xl font-extrabold text-[#111111] tracking-tight">
              About Apna Micro
            </h1>
            <p className="text-xs sm:text-sm text-[#525252]">
              Turn question banks and PDFs into compact A4 micro sheets.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-2xl bg-[#E31E24] text-white text-sm font-bold hover:bg-[#C8191E] shrink-0"
          >
            Create Micro <ArrowRight className="w-4 h-4" />
          </Link>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <article className="p-4 rounded-2xl bg-white border border-[#E5E5E5] space-y-1.5">
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#E31E24] flex items-center justify-center">
              <BookOpenCheck className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-[#111111]">Exam Structure</h2>
            <p className="text-xs text-[#525252]">Marks-fitted bullets, formulas, and compact columns.</p>
          </article>
          <article className="p-4 rounded-2xl bg-white border border-[#E5E5E5] space-y-1.5">
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#E31E24] flex items-center justify-center">
              <Cpu className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-[#111111]">Platform AI + OCR</h2>
            <p className="text-xs text-[#525252]">Automatic server-side Groq AI and browser Tesseract OCR.</p>
          </article>
          <article className="p-4 rounded-2xl bg-white border border-[#E5E5E5] space-y-1.5">
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#E31E24] flex items-center justify-center">
              <Printer className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-[#111111]">Vector Print Output</h2>
            <p className="text-xs text-[#525252]">Exact A4 vector PDFs and 150–600 DPI PNGs.</p>
          </article>
        </section>

        <section className="p-5 rounded-2xl bg-white border border-[#E5E5E5] space-y-2">
          <h2 className="text-sm font-bold text-[#111111]">Privacy &amp; Data Control</h2>
          <p className="text-xs text-[#525252] leading-relaxed">
            Notes save locally in browser IndexedDB with optional Firebase sync. Optional BYOK keys stay in localStorage and are never uploaded to Firestore.
          </p>
        </section>
      </div>
    </PublicSiteChrome>
  );
}
