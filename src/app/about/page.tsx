import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Cpu, Printer } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { buildBreadcrumbJsonLd, buildPublicMetadata } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'About Apna Micro',
  description:
    'Learn how Apna Micro turns long exam answers, question banks, and scanned notes into clean, printable A4 Micro Notes.',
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
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <header className="p-6 sm:p-8 rounded-2xl bg-white border border-[#E5E5E5] flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-xl">
            <p className="text-xs font-bold uppercase tracking-wider text-[#E31E24]">
              Micro Notes Maker for Students
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#111111] tracking-tight">
              About Apna Micro
            </h1>
            <p className="text-sm sm:text-base text-[#525252] leading-relaxed">
              Apna Micro is an AI-powered micro notes maker built to help students and educators convert lengthy textbook answers, multi-source notes, and examination question banks into crisp, print-ready A4 sheets.
            </p>
          </div>
          <div className="shrink-0 flex justify-center bg-[#FAFAFA] border border-[#E5E5E5] rounded-2xl p-5">
            <BrandMark variant="full" compact />
          </div>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <article className="p-5 rounded-2xl bg-white border border-[#E5E5E5] space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center">
              <BookOpenCheck className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#111111]">Structured for Exams</h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              Every answer stays organized with numbered headings, concise bullet points, formulas, and attached diagrams calibrated for 2 to 16 marks.
            </p>
          </article>
          <article className="p-5 rounded-2xl bg-white border border-[#E5E5E5] space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center">
              <Cpu className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#111111]">Flexible AI &amp; Browser OCR</h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              Use Firebase AI Logic, your own BYOK keys (Gemini, OpenAI, Anthropic, Ollama), or offline deterministic structuring with English + Hindi OCR.
            </p>
          </article>
          <article className="p-5 rounded-2xl bg-white border border-[#E5E5E5] space-y-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center">
              <Printer className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#111111]">True A4 Print Accuracy</h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              What you see on the live white-and-black A4 canvas matches the exported vector PDF (595.28 × 841.89 pt) and PNG pages at 150, 300, or 600 DPI.
            </p>
          </article>
        </section>

        <section className="p-6 rounded-2xl bg-white border border-[#E5E5E5] space-y-3">
          <h2 className="text-lg font-bold text-[#111111]">Privacy &amp; Student Data Control</h2>
          <p className="text-sm text-[#525252] leading-relaxed">
            Apna Micro runs on Firebase Spark with full browser IndexedDB support and optional Firebase Authentication + Cloud Firestore sync. Optional BYOK AI API keys stay strictly inside this browser&apos;s localStorage and are never uploaded to Firestore. Projects, version snapshots, and full JSON backups remain under your direct control.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E31E24] text-white text-sm font-bold hover:bg-[#C8191E] transition-colors"
            >
              Start Creating Notes <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/features/"
              className="inline-flex items-center px-4 py-2.5 rounded-xl border border-[#D4D4D4] bg-white text-[#111111] text-sm font-bold hover:bg-[#F5F5F5] transition-colors"
            >
              Explore Features
            </Link>
          </div>
        </section>
      </div>
    </PublicSiteChrome>
  );
}
