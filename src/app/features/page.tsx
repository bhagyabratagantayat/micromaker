import Link from 'next/link';
import {
  ArrowRight,
  Columns,
  FileImage,
  FileText,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { buildBreadcrumbJsonLd, buildPublicMetadata } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'Features – Apna Micro',
  description:
    'A4 1–6 column micro notes, automatic Groq AI answers, PDF OCR import, vector PDF, and 600 DPI PNG export.',
  path: '/features',
  absoluteTitle: true,
});

const FEATURES = [
  {
    icon: Columns,
    title: '1–6 Column A4 Layout',
    detail: 'Exact 210 × 297 mm pagination with custom margins and 3–24 pt sizing.',
  },
  {
    icon: Sparkles,
    title: 'Automatic AI Answers',
    detail: 'Generate marks-calibrated answers from PDFs or questions via server-side Groq AI.',
  },
  {
    icon: Upload,
    title: 'PDF & Bilingual OCR',
    detail: 'Extract text PDFs or scanned English/Hindi question papers inside the browser.',
  },
  {
    icon: FileText,
    title: 'Vector A4 PDF Export',
    detail: 'Sharp 595.28 × 841.89 pt searchable PDFs with embedded Unicode fonts.',
  },
  {
    icon: FileImage,
    title: '150 / 300 / 600 DPI PNG',
    detail: 'Lossless page images and bundled PDF + PNG ZIP archives.',
  },
  {
    icon: ShieldCheck,
    title: 'Offline + Sync Storage',
    detail: 'Instant browser IndexedDB storage with optional Firebase Sync and JSON backups.',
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
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-6">
        <section className="bg-[#111111] rounded-3xl p-5 sm:p-7 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">
              Apna Micro Features
            </h1>
            <p className="text-xs sm:text-sm text-neutral-300">
              AI answers, PDF extraction, and A4 print export.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-2xl bg-[#E31E24] hover:bg-[#C8191E] text-white font-bold text-sm shrink-0 transition-colors"
          >
            Open Studio <ArrowRight className="w-4 h-4" />
          </Link>
        </section>

        <section aria-labelledby="features-grid-heading" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <h2 id="features-grid-heading" className="sr-only">
            Features List
          </h2>
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <article
                key={item.title}
                className="p-4 rounded-2xl bg-white border border-[#E5E5E5] flex items-start gap-3"
              >
                <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[#111111]">{item.title}</h3>
                  <p className="text-xs text-[#525252] mt-0.5 leading-snug">{item.detail}</p>
                </div>
              </article>
            );
          })}
        </section>
      </div>
    </PublicSiteChrome>
  );
}
