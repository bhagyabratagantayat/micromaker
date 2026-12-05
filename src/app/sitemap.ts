import type { MetadataRoute } from 'next';
import { canonicalUrl } from '@/lib/seo';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    {
      url: canonicalUrl('/'),
      lastModified: now,
      changeFrequency: 'weekly',
      priority: 1,
    },
    {
      url: canonicalUrl('/features/'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: canonicalUrl('/about/'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: canonicalUrl('/contact/'),
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ];
}
