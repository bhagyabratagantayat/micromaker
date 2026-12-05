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
import { BrandMark } from '@/components/BrandMark';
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
      'Generate marks-calibrated (2, 4, 6, 8, or 16 marks) answers via Firebase AI Logic or BYOK keys (Gemini, OpenAI, Anthropic, Ollama), structure raw notes, or combine multiple answers into one.',
  },
  {
    icon: Upload,
    title: 'Vector PDF & Bilingual OCR Import',
    detail:
      'Extract text-based question bank PDFs in-browser via pdfjs-dist or run bilingual Tesseract OCR (English and Hindi Devanagari) on scanned PDFs and study photos.',
  },
  {
    icon: FileText,
    title: 'Genuine Vector A4 PDF Export',
    detail:
      'Client-side pdf-lib renders searchable, selectable-text 595.28 × 841.89 pt A4 PDFs with embedded Unicode & Hindi Noto fonts ready for sharp black-and-white printing.',
  },
  {
    icon: FileImage,
    title: 'Ultra-HD 150 / 300 / 600 DPI PNG & ZIP',
    detail:
      'Rasterizes every A4 page cleanly to lossless PNG images (up to 4961 × 7016 px at 600 DPI) and packages downloadable PNG archives and complete PDF + PNG ZIP bundles.',
  },
  {
    icon: ShieldCheck,
    title: 'Private BYOK Storage, IndexedDB & Firestore',
    detail:
      'Works offline immediately with browser IndexedDB, supports portable JSON backups and legacy SQLite JSON imports, and syncs across devices when signed in while keeping BYOK API keys local to your browser.',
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
        <section className="bg-[#111111] rounded-2xl p-6 sm:p-8 text-white border border-[#111111] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#E31E24] text-white text-[11px] font-bold uppercase tracking-wider">
              Micro Notes Maker for Students
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Built for Compact, Exam-Ready A4 Study Notes
            </h1>
            <p className="text-sm sm:text-base text-neutral-300 leading-relaxed">
              Apna Micro combines structured Q&amp;A editing, AI consolidation, bilingual OCR, and exact A4 vector printing in one workspace built for both desktop and mobile screens.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E31E24] hover:bg-[#C8191E] text-white font-bold text-sm transition-colors"
              >
                Open Apna Micro Studio <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/register/"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 bg-white text-[#111111] font-bold text-sm hover:bg-neutral-100 transition-colors"
              >
                Create Free Account
              </Link>
            </div>
          </div>
          <div className="hidden md:flex shrink-0 bg-white rounded-2xl p-4 border border-[#E5E5E5]">
            <BrandMark variant="full" compact />
          </div>
        </section>

        <section aria-labelledby="features-grid-heading" className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-2">
            <h2 id="features-grid-heading" className="text-xl font-extrabold text-[#111111]">
              Core Capabilities
            </h2>
            <span className="text-xs font-bold uppercase tracking-wider text-[#E31E24]">A4 Study Studio</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <article
                  key={item.title}
                  className="p-5 rounded-2xl bg-white border border-[#E5E5E5] hover:border-[#111111] transition-colors space-y-2.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#111111]">{item.title}</h3>
                  <p className="text-sm text-[#525252] leading-relaxed">{item.detail}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="p-6 rounded-2xl bg-white border border-[#E5E5E5] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#111111] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#E31E24]" /> Ready to condense your next question bank?
            </h2>
            <p className="text-sm text-[#525252]">
              Start a blank 4-column sheet, paste Q&amp;As, or upload a PDF inside Apna Micro.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#E31E24] hover:bg-[#C8191E] text-white text-sm font-bold shrink-0 transition-colors"
          >
            Launch Studio
          </Link>
        </section>
      </div>
    </PublicSiteChrome>
  );
}
