import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Cpu, Printer } from 'lucide-react';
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
        <header className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            Bade Answers, Chhote Notes. Apna Micro!
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            About Apna Micro
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Apna Micro is an AI-powered micro notes maker built to help students and educators convert lengthy textbook answers, multi-source notes, and examination question banks into crisp, print-ready A4 sheets.
          </p>
        </header>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <article className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <BookOpenCheck className="w-6 h-6 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Structured for Exams</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every answer stays organized with numbered headings, concise bullet points, formulas, and attached diagrams calibrated for 2 to 16 marks.
            </p>
          </article>
          <article className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <Cpu className="w-6 h-6 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Flexible AI &amp; OCR</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Connect Google Gemini, OpenAI, Anthropic, or local Ollama securely on the server, or use deterministic structuring and English + Hindi OCR for offline study packets.
            </p>
          </article>
          <article className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <Printer className="w-6 h-6 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">True Print Accuracy</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              What you see on the live A4 canvas matches the exported vector PDF (595.28 × 841.89 pt) and Ultra-HD PNG pages at 150, 300, or 600 DPI.
            </p>
          </article>
        </section>

        <section className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Privacy &amp; Data Control</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            AI provider credentials configured in Settings are stored server-side and are never exposed in client-side JavaScript bundles. Projects, templates, version snapshots, and exports remain under your control with full backup and restore support.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-bold hover:bg-blue-800"
            >
              Start Creating Notes <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/features"
              className="inline-flex items-center px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50"
            >
              Explore Features
            </Link>
          </div>
        </section>
      </div>
    </PublicSiteChrome>
  );
}
