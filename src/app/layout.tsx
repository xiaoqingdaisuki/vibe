/** 站点根布局，组合元数据、主题初始化与公共页面外壳 */

import type { Metadata, Viewport } from 'next';
import { siteConfig } from '@/lib/site';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { ServiceWorkerRegistration } from '@/components/layout/ServiceWorkerRegistration';
import { ThemeProvider } from '@/components/layout/ThemeProvider';
import { getThemeInitializationScript, DEFAULT_THEME, THEME_COLORS } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.name,
    template: '%s | Vibe',
  },
  description: siteConfig.description,
  keywords: ['web lab', 'next.js', 'experiments', 'tools'],
  authors: [{ name: siteConfig.author }],
  applicationName: siteConfig.name,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/vibe-icon.svg', type: 'image/svg+xml' },
      { url: '/icon', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: siteConfig.name,
    statusBarStyle: 'default',
  },
  other: {
    'apple-mobile-web-app-capable': 'yes',
  },
  openGraph: {
    type: 'website',
    locale: 'zh_CN',
    siteName: siteConfig.name,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: THEME_COLORS.light,
  viewportFit: 'cover',
};

// 全局布局：站点外壳，包含头部、主内容区和页脚
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const theme = DEFAULT_THEME;

  return (
    <html lang="zh-CN" data-theme={theme} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        {/* 同步内联脚本在首屏绘制前迁移旧设置，不等待 Next 客户端运行时 */}
        <script id="theme-initialization" dangerouslySetInnerHTML={{ __html: getThemeInitializationScript() }} />
      </head>
      <body>
        <ThemeProvider initialTheme={theme}>
          <ServiceWorkerRegistration />
          <div className="flex min-h-screen flex-col">
            <SiteHeader />
            <main className="flex-1">{children}</main>
            <SiteFooter />
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
