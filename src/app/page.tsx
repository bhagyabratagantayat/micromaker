import { DashboardClient } from '@/components/DashboardClient';
import { buildPublicMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from '@/lib/seo';

export const metadata = buildPublicMetadata({
  title: 'Apna Micro – AI Micro Notes Maker | Create A4 Study Notes',
  description: SITE_DESCRIPTION,
  path: '/',
  absoluteTitle: true,
});

export default function HomePage() {
  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      alternateName: SITE_TAGLINE,
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: SITE_NAME,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      url: `${SITE_URL}/`,
      description: SITE_DESCRIPTION,
      featureList: [
        '1 to 4 column A4 layout engine',
        'AI question-to-answer generation and multi-answer consolidation',
        'Browser PDF text extraction and English/Hindi OCR',
        'Client-side selectable-text A4 PDF export and 300/600 DPI PNG rendering',
      ],
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <DashboardClient />
    </>
  );
}
