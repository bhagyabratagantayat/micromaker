import Link from 'next/link';
import {
  ArrowRight,
  Columns,
  FileImage,
  FileText,
  Layers,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { buildBreadcrumbJsonLd, buildPublicMetadata } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'Features – Apna Micro',
  description:
    'Explore Apna Micro features: 1–4 column A4 layout engine, AI answer generation and consolidation, English + Hindi OCR, vector PDF export, and 600 DPI PNG rendering.',
  path: '/features',
  absoluteTitle: true,
});

const FEATURES = [
  {
    icon: Columns,
    title: 'Precision 1–4 Column A4 Layout Engine',
    detail:
      'Paginates notes across exact 210 × 297 mm A4 pages with 1, 2, 3, or 4 columns, vertical dividers, custom margins, snap-to-grid positioning, and font sizes from 7 pt to 24 pt.',
  },
  {
    icon: Sparkles,
    title: '3-Mode AI Answer Engine',
    detail:
      'Generate marks-calibrated (2, 4, 6, 8, or 16 marks) answers via Gemini, OpenAI, Anthropic, or Ollama, convert raw notes into structured headings, or deduplicate and combine multiple answers into one.',
  },
  {
    icon: Upload,
    title: 'Vector PDF & Bilingual OCR Import',
    detail:
      'Import text-based question bank PDFs directly or run column-aware Tesseract OCR (English and Hindi Devanagari) on scanned PDFs and study photos.',
  },
  {
    icon: FileText,
    title: 'Genuine Vector A4 PDF Export',
    detail:
      'Headless Chromium renders searchable, selectable-text A4 PDFs with embedded fonts and crisp monochrome or accent styling ready for instant printing.',
  },
  {
    icon: FileImage,
    title: 'Ultra-HD 150 / 300 / 600 DPI PNG & ZIP',
    detail:
      'PyMuPDF rasterizes every exported page to lossless PNG files and packages single images, PNG-only archives, or complete PDF + PNG ZIP bundles.',
  },
  {
    icon: ShieldCheck,
    title: 'Server-Side Secrets & SQLite Backups',
    detail:
      'API keys stay strictly server-side, uploaded files pass magic-byte validation, inline SVGs are sanitized, and full database hot backups can be downloaded or restored anytime.',
  },
];

export default function FeaturesPage() {
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Features', path: '/features' },
  ]);

  return (
    <PublicSiteChrome>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        <section className="bg-gradient-to-r from-blue-700 to-blue-600 rounded-2xl p-6 sm:p-8 text-white shadow-sm space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-100">
            Bade Answers, Chhote Notes. Apna Micro!
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
            Built for Compact, Exam-Ready A4 Study Notes
          </h1>
          <p className="text-sm sm:text-base text-blue-50 max-w-2xl leading-relaxed">
            Apna Micro combines structured Q&amp;A editing, AI consolidation, bilingual OCR, and exact A4 vector printing in one workspace that works smoothly on both desktop and mobile screens.
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-blue-700 font-bold text-sm hover:bg-blue-50 transition-colors"
            >
              Open Apna Micro Studio <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </section>

        <section aria-labelledby="features-grid-heading" className="space-y-4">
          <h2 id="features-grid-heading" className="text-xl font-bold text-slate-900">
            Core Capabilities
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-2.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.detail}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="p-6 rounded-2xl bg-white border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-700" /> Ready to condense your next question bank?
            </h2>
            <p className="text-sm text-slate-600">
              Start a blank 4-column sheet, paste Q&amp;As, or upload a PDF inside Apna Micro.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold shrink-0"
          >
            Launch Studio
          </Link>
        </section>
      </div>
    </PublicSiteChrome>
  );
}
