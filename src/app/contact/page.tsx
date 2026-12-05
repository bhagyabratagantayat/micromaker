import Link from 'next/link';
import { Code2, ExternalLink, LifeBuoy } from 'lucide-react';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { buildBreadcrumbJsonLd, buildPublicMetadata } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'Contact Apna Micro',
  description:
    'Get support, report issues, or review technical documentation for Apna Micro.',
  path: '/contact',
  absoluteTitle: true,
});

export default function ContactPage() {
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Contact', path: '/contact' },
  ]);

  return (
    <PublicSiteChrome>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
        <header className="space-y-2 border-b border-[#E5E5E5] pb-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[#E31E24]">
            Micro Notes Maker for Students
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#111111] tracking-tight">
            Contact Apna Micro
          </h1>
          <p className="text-base text-[#525252]">
            Need help with PDF export, OCR language packs, AI provider setup, or bug reports? Use the official channels below.
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section className="p-5 rounded-2xl bg-white border border-[#E5E5E5] space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center">
              <Code2 className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#111111]">Source &amp; Issue Tracker</h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              Submit bug reports, feature requests, or self-hosting questions on the official GitHub repository.
            </p>
            <a
              href="https://github.com/bhagyabratagantayat/micromaker/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#E31E24] hover:underline"
            >
              Open GitHub Issues <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </section>

          <section className="p-5 rounded-2xl bg-white border border-[#E5E5E5] space-y-3">
            <div className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#E31E24] flex items-center justify-center">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#111111]">Quick Setup &amp; Keys</h2>
            <p className="text-sm text-[#525252] leading-relaxed">
              Configure your local BYOK AI API key in Studio Settings &amp; Keys, test connectivity, or manage portable JSON workspace backups.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#E31E24] hover:underline"
            >
              Go to Studio Settings
            </Link>
          </section>
        </div>
      </div>
    </PublicSiteChrome>
  );
}
