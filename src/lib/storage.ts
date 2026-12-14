/** 封装可容错的浏览器 JSON 存储读写 */

// 从 localStorage 读取并解析 JSON 值
export function getStorageItem<T>(key: string, defaultValue: T): T {
  if (typeof window === 'undefined') return defaultValue;

  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : defaultValue;
  } catch {
    return defaultValue;
  }
}

export type WriteResult = { ok: true } | { ok: false; reason: 'quota' | 'unavailable' };
// 统一存储写入错误，调用方决定如何保留未保存的数据
export function writeJson(storage: Pick<Storage, 'setItem'> | null, key: string, value: unknown): WriteResult {
  if (!storage) return { ok: false, reason: 'unavailable' };
  try {
    storage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error && error.name === 'QuotaExceededError' ? 'quota' : 'unavailable',
    };
  }
}
// 兼容浏览器拒绝访问本地存储的情况
export function setStorageItem<T>(key: string, value: T): boolean {
  try {
    return writeJson(window.localStorage, key, value).ok;
  } catch {
    return false;
  }
}
