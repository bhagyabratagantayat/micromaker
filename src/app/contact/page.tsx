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
        <header className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
            Bade Answers, Chhote Notes. Apna Micro!
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Contact Apna Micro
          </h1>
          <p className="text-base text-slate-600">
            Need help with PDF export, OCR language packs, AI provider setup, or bug reports? Use the official channels below.
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <section className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
            <Code2 className="w-6 h-6 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Source &amp; Issue Tracker</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Submit bug reports, feature requests, or self-hosting questions on the official GitHub repository.
            </p>
            <a
              href="https://github.com/bhagyabratagantayat/micromaker/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline"
            >
              Open GitHub Issues <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </section>

          <section className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
            <LifeBuoy className="w-6 h-6 text-blue-700" />
            <h2 className="text-base font-bold text-slate-900">Quick Setup Checks</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Configure your AI API key in the Studio Settings panel and run Test AI Connection, or verify runtime readiness via the Studio health endpoint.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-700 hover:underline"
            >
              Go to Studio Settings
            </Link>
          </section>
        </div>
      </div>
    </PublicSiteChrome>
  );
}
