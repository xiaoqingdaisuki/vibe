import type { MetadataRoute } from 'next';
import { siteConfig } from '@/lib/site';
import { getPublishedBlogSlugs } from '@/features/blog/lib/posts';
import { getAllLabAppSlugs } from '@/features/lab/lib/get-lab-apps';

// 仅列出公开页面和已发布的文章
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    '/',
    '/about',
    '/lab',
    '/blog',
    ...getPublishedBlogSlugs().map((slug) => '/blog/' + slug),
    ...getAllLabAppSlugs().map((slug) => '/lab/' + slug),
  ];
  return pages.map((path) => ({ url: new URL(path, siteConfig.url).href }));
}
