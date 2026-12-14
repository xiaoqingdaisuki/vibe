/** 首页路由，组合站点介绍与最近更新 */

import Link from 'next/link';
import { BlogCard } from '@/features/blog/components/BlogCard';
import { getPublishedBlogPostBySlug } from '@/features/blog/lib/posts';
import { getRecentUpdates, RECENT_UPDATE_REFERENCES } from '@/features/home/lib/get-recent-updates';
import { LabCard } from '@/features/lab/components/LabCard';
import { labApps } from '@/features/lab/registry';
import styles from './styles/Home.module.css';

export const metadata = {
  title: 'Home',
  description: 'Vibe - A personal Web Lab for apps, experiments and demos.',
};

// 首页组件，展示站点介绍和最近更新
export default function HomePage() {
  const recentUpdates = getRecentUpdates({
    apps: labApps,
    posts: RECENT_UPDATE_REFERENCES.map((ref) =>
      ref.kind === 'blog' ? getPublishedBlogPostBySlug(ref.slug) : null,
    ).filter((post) => post !== null),
  });

  return (
    <div className={styles.hero}>
      {/* 带强调圆点的大标题 */}
      <div className={styles.titleWrap}>
        <h1 className={styles.title}>Vibe</h1>
      </div>

      {/* 站点标语 */}
      <p className={styles.tagline}>Personal Web Lab</p>

      {/* 分类标签 */}
      <div className={styles.categories}>
        <span className={`${styles.catTag} ${styles['catTag--accent']}`}>Apps</span>
        <span className={styles.catTag}>Blog</span>
        <span className={styles.catTag}>Experiments</span>
        <span className={styles.catTag}>Tools</span>
        <span className={styles.catTag}>Games</span>
        <span className={styles.catTag}>AI</span>
      </div>

      {/* 分隔线 */}
      <div className={styles.divider} />

      {/* 主要内容 */}
      <section className={`${styles.description} space-y-5 text-base leading-relaxed text-secondary`}>
        <p>
          Vibe is a personal Web Lab — not just a blog, but a container for various web applications, tools, games,
          experiments, and interactive demos.
        </p>
      </section>

      <div className={styles.actions}>
        <Link href="/lab" className={styles.exploreButton}>
          <span>Explore Lab</span>
          <svg
            className={styles.exploreArrow}
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M5 12h14" />
            <path d="m13 6 6 6-6 6" />
          </svg>
        </Link>
      </div>

      {recentUpdates.length > 0 && (
        <section className={styles.recent} aria-labelledby="recent-updates-title">
          <div className={styles.recentHeading}>
            <span className="eyebrow">Latest</span>
            <h2 id="recent-updates-title" className={styles.recentTitle}>
              Recent updates
            </h2>
          </div>
          <div className={styles.recentGrid}>
            {recentUpdates.map((update) =>
              update.kind === 'lab' ? (
                <LabCard key={`lab-${update.item.slug}`} app={update.item} />
              ) : (
                <BlogCard key={`blog-${update.item.slug}`} post={update.item} />
              ),
            )}
          </div>
        </section>
      )}
    </div>
  );
}
