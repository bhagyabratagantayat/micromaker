import { DashboardClient } from '@/components/DashboardClient';
import { getAppSettings, listExports, listProjects, listTemplates } from '@/lib/db';
import { buildPublicMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export const metadata = buildPublicMetadata({
  title: 'Apna Micro – AI Micro Notes Maker | Create A4 Study Notes',
  description: SITE_DESCRIPTION,
  path: '/',
  absoluteTitle: true,
});

export default function HomePage() {
  const projects = listProjects();
  const templates = listTemplates();
  const exportsList = listExports();
  const settings = getAppSettings();

  const structuredData = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      alternateName: SITE_TAGLINE,
      url: SITE_URL,
      description: SITE_DESCRIPTION,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: SITE_NAME,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web',
      url: SITE_URL,
      description: SITE_DESCRIPTION,
      featureList: [
        '1 to 4 column A4 layout engine',
        'AI question-to-answer generation and multi-answer consolidation',
        'Vector PDF and bilingual English/Hindi OCR import',
        'Vector PDF export and 150/300/600 DPI PNG rendering',
      ],
    },
  ];

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <DashboardClient
        initialProjects={projects}
        initialTemplates={templates}
        initialExports={exportsList}
        initialSettings={settings}
      />
    </>
  );
}
