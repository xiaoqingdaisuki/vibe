import { useSyncExternalStore } from 'react';
import { getLibrary, getServerLibrary, saveLibrary, subscribeLibrary } from './storage';
import type { Place } from './types';
// 管理收藏与历史记录的订阅和写入反馈
export function useMapLibrary(setError: (message: string) => void, setNotice: (message: string) => void) {
  const library = useSyncExternalStore(subscribeLibrary, getLibrary, getServerLibrary);
  // 收藏只由用户主动保存，写入失败时给出清晰反馈
  function toggleFavorite(selected: Place): void {
    const exists = library.favorites.some((item) => item.id === selected.id);
    if (!exists && library.favorites.length >= 100) {
      setError('最多保存 100 个地点，请先移除一些收藏。');
      return;
    }
    const favorites = exists
      ? library.favorites.filter((item) => item.id !== selected.id)
      : [selected, ...library.favorites];
    const saved = saveLibrary({ ...library, favorites });
    setNotice(
      saved ? (exists ? '已取消收藏。' : '已收藏到当前浏览器。') : '浏览器存储不可用，此收藏仅在当前页面保留。',
    );
  }

  // 清空历史记录并保留收藏
  function clearHistory() {
    if (!saveLibrary({ ...library, history: [] })) setNotice('浏览器存储不可用，历史记录仅在当前页面清空。');
  }
  return { library, toggleFavorite, clearHistory };
}
