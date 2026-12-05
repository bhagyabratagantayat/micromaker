import type { Metadata } from 'next';

export const SITE_NAME = 'Apna Micro';
export const SITE_TAGLINE = 'Micro Notes Maker for Students';
export const SITE_DESCRIPTION =
  'Apna Micro is an AI-powered micro notes maker that transforms questions, answers and study materials into compact, organized, print-ready A4 PDF notes.';
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://apnamicro.web.app').replace(/\/+$/, '');

export function canonicalUrl(pathname: string): string {
  if (pathname === '/' || pathname === '') return `${SITE_URL}/`;
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const withSlash = normalized.endsWith('/') ? normalized : `${normalized}/`;
  return `${SITE_URL}${withSlash}`;
}

export function buildPublicMetadata({
  title,
  description,
  path,
  absoluteTitle = false,
}: {
  title: string;
  description: string;
  path: string;
  absoluteTitle?: boolean;
}): Metadata {
  const url = canonicalUrl(path);
  const fullTitle = absoluteTitle ? { absolute: title } : title;

  return {
    title: fullTitle,
    description,
    alternates: {
      canonical: url,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description,
      url,
      images: [
        {
          url: `${SITE_URL}/og-image.png`,
          width: 1200,
          height: 630,
          alt: `${SITE_NAME} — ${SITE_TAGLINE}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`${SITE_URL}/og-image.png`],
    },
  };
}

export function buildBreadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}
