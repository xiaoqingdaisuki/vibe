/** 博客：本地文章读取与元数据校验 */

import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import type { BlogPost, BlogPostMetadata } from '../types';

const BLOG_DIR = path.join(process.cwd(), 'src/content/blog');
const BLOG_EXTENSIONS = ['.mdx', '.md'] as const;
const BLOG_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

// 以日历日期进行排序，防止无效月份和闰日参与列表
function validDate(value: string): boolean {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
// 校验并提取 gray-matter frontmatter 中的元数据
function parseBlogMetadata(data: unknown): BlogPostMetadata | null {
  if (typeof data !== 'object' || data === null) {
    return null;
  }

  const metadata = data as Record<string, unknown>;
  const tags = metadata.tags;

  if (
    typeof metadata.title !== 'string' ||
    typeof metadata.description !== 'string' ||
    typeof metadata.date !== 'string' ||
    !validDate(metadata.date) ||
    typeof metadata.category !== 'string'
  ) {
    return null;
  }

  if (tags !== undefined && (!Array.isArray(tags) || tags.some((tag) => typeof tag !== 'string'))) {
    return null;
  }

  if (metadata.updated !== undefined && (typeof metadata.updated !== 'string' || !validDate(metadata.updated))) {
    return null;
  }

  if (metadata.cover !== undefined && typeof metadata.cover !== 'string') {
    return null;
  }

  if (typeof metadata.published !== 'boolean') {
    return null;
  }

  if (metadata.pinned !== undefined && typeof metadata.pinned !== 'boolean') {
    return null;
  }

  return {
    title: metadata.title,
    description: metadata.description,
    date: metadata.date,
    updated: metadata.updated,
    tags: tags ?? [],
    category: metadata.category,
    published: metadata.published,
    pinned: metadata.pinned,
    cover: metadata.cover,
  };
}

// 读取单个博客文件并解析为 BlogPost 对象
function readBlogFile(filePath: string): BlogPost | null {
  const slug = path.basename(filePath, path.extname(filePath));
  const fileContent = fs.readFileSync(filePath, 'utf-8');
  const { data, content } = matter(fileContent);
  const metadata = parseBlogMetadata(data);

  if (!metadata) {
    return null;
  }

  return {
    slug,
    title: metadata.title,
    description: metadata.description,
    date: metadata.date,
    updated: metadata.updated,
    tags: metadata.tags || [],
    category: metadata.category,
    published: metadata.published,
    pinned: metadata.pinned,
    cover: metadata.cover,
    content,
  };
}

// 根据 slug 解析对应的博客文件完整路径
function resolveBlogPostPath(slug: string): string | null {
  if (!BLOG_SLUG_PATTERN.test(slug)) return null;

  for (const extension of BLOG_EXTENSIONS) {
    const filePath = path.join(BLOG_DIR, `${slug}${extension}`);
    if (fs.existsSync(filePath)) {
      return filePath;
    }
  }

  return null;
}

// 返回所有博客文章的 slug 列表
export function getAllBlogSlugs(): string[] {
  if (!fs.existsSync(BLOG_DIR)) return [];

  return fs
    .readdirSync(BLOG_DIR)
    .filter((file) => BLOG_EXTENSIONS.some((extension) => file.endsWith(extension)))
    .map((file) => file.replace(/\.(mdx|md)$/, ''));
}

// 获取所有已发布的博客文章，置顶文章优先
export function getBlogPosts(): BlogPost[] {
  return getAllBlogSlugs()
    .map((slug) => getBlogPostBySlug(slug))
    .filter((post): post is BlogPost => post !== null && post.published)
    .sort(
      // 优先排列置顶文章，其余文章按日期倒序排列
      (left, right) => {
        const leftIsPinned = Boolean(left.pinned);
        const rightIsPinned = Boolean(right.pinned);

        if (leftIsPinned !== rightIsPinned) {
          return Number(rightIsPinned) - Number(leftIsPinned);
        }

        return right.date.localeCompare(left.date);
      },
    );
}

// 根据 slug 查找博客文章，返回 null 表示不存在
export function getBlogPostBySlug(slug: string): BlogPost | null {
  const filePath = resolveBlogPostPath(slug);

  if (!filePath) {
    return null;
  }

  return readBlogFile(filePath);
}

// 根据 slug 查找已发布的博客文章
export function getPublishedBlogPostBySlug(slug: string): BlogPost | null {
  const post = getBlogPostBySlug(slug);
  return post?.published ? post : null;
}

// 返回所有已发布博客文章的 slug 列表
export function getPublishedBlogSlugs(): string[] {
  return getBlogPosts().map((post) => post.slug);
}
