import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';
import { CHANGELOG } from '@/lib/content';

export default function sitemap(): MetadataRoute.Sitemap {
  const latest = new Date(CHANGELOG[0].date + 'T00:00:00Z');
  const legal = new Date('2026-11-28T00:00:00Z');
  return [
    { url: `${SITE_URL}/`, lastModified: latest, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/pricing`, lastModified: latest, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE_URL}/changelog`, lastModified: latest, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${SITE_URL}/terms`, lastModified: legal, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE_URL}/privacy`, lastModified: legal, changeFrequency: 'yearly', priority: 0.3 }
  ];
}
