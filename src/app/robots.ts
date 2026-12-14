import type { MetadataRoute } from 'next';
import { siteConfig } from '@/lib/site';

// 搜索引擎仅索引公开页面
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/offline'] },
    sitemap: new URL('/sitemap.xml', siteConfig.url).href,
  };
}
