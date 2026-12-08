import Link from 'next/link';
import { Code2, ExternalLink, LifeBuoy } from 'lucide-react';
import { PublicSiteChrome } from '@/components/PublicSiteChrome';
import { buildBreadcrumbJsonLd, buildPublicMetadata } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'Contact Apna Micro',
  description: 'Support and issue tracker for Apna Micro.',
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
      <div className="max-w-3xl mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-5">
        <header className="space-y-1 border-b border-[#E5E5E5] pb-4">
          <h1 className="text-xl sm:text-3xl font-extrabold text-[#111111] tracking-tight">
            Contact &amp; Support
          </h1>
          <p className="text-xs sm:text-sm text-[#525252]">
            Report issues or configure optional settings.
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <section className="p-4 rounded-2xl bg-white border border-[#E5E5E5] space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#E31E24] flex items-center justify-center">
              <Code2 className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-[#111111]">GitHub Issues</h2>
            <p className="text-xs text-[#525252]">Submit bugs or feature requests.</p>
            <a
              href="https://github.com/bhagyabratagantayat/micromaker/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E31E24] hover:underline min-h-[36px]"
            >
              Open Issues <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </section>

          <section className="p-4 rounded-2xl bg-white border border-[#E5E5E5] space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] text-[#E31E24] flex items-center justify-center">
              <LifeBuoy className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-[#111111]">Studio Settings</h2>
            <p className="text-xs text-[#525252]">Manage defaults, BYOK keys, and JSON backups.</p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#E31E24] hover:underline min-h-[36px]"
            >
              Open Studio
            </Link>
          </section>
        </div>
      </div>
    </PublicSiteChrome>
  );
}
