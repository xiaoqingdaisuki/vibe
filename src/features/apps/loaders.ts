/** 通过显式动态导入映射按需加载 Lab 应用 */

// 定义 Lab 应用按需加载器的类型
import type { AppSlug } from '../lab/registry';
export type LabAppLoader = () => Promise<{
  default: React.ComponentType;
}>;

const LAB_APP_LOADERS = {
  keyboard: () => import('./keyboard/page-client'),
  // 按需加载应用
  map: () => import('./map/page-client'),
  editor: () => import('./editor/page-client'),
  sudoku: () => import('./sudoku/page-client'),
  minesweeper: () => import('./minesweeper/page-client'),
  skill: () => import('./skill/page-client'),
  timezone: () => import('./timezone/page-client'),
  rss: () => import('./rss/page-client'),
  rpg: () => import('./game/page-client'),
  agent: () => import('./agent/page-client'),
  note: () => import('./note/page-client'),
  mahjong: () => import('./mahjong/page-client'),
  gba: () => import('./gba/page-client'),
} satisfies Record<AppSlug, LabAppLoader>;

// 根据应用标识获取对应的按需加载器
export function getLabAppLoader(slug: string): LabAppLoader | undefined {
  return Object.hasOwn(LAB_APP_LOADERS, slug) ? LAB_APP_LOADERS[slug as AppSlug] : undefined;
}
