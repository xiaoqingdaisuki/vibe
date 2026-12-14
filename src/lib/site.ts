/** 集中定义站点信息、导航与外部链接配置 */

export const siteConfig = {
  name: 'Vibe',
  description: 'A personal Web Lab for apps, experiments, and public API powered demos.',
  url:
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL
      : 'http://localhost:3000'),
  author: 'xiaoqingdaisuki',
  social: {
    github: 'https://github.com/xiaoqingdaisuki',
  },
} as const;
