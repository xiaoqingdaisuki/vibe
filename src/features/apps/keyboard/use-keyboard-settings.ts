import { useEffect, useEffectEvent, useState } from 'react';

const storageKey = 'vibe:keyboard:v1';
const defaults = { key: 'Space', seconds: 10, keyboard: 0, mouse: 0 };
export type Settings = typeof defaults;

// 读取并校验本机设置，隐私模式下仍可正常测试
function readSettings(): Settings | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (
      data &&
      typeof data === 'object' &&
      'key' in data &&
      typeof data.key === 'string' &&
      /^[a-zA-Z0-9]{1,40}$/.test(data.key) &&
      'seconds' in data &&
      typeof data.seconds === 'number' &&
      validDuration(data.seconds) &&
      'keyboard' in data &&
      typeof data.keyboard === 'number' &&
      Number.isFinite(data.keyboard) &&
      data.keyboard >= 0 &&
      'mouse' in data &&
      typeof data.mouse === 'number' &&
      Number.isFinite(data.mouse) &&
      data.mouse >= 0
    )
      return { key: data.key, seconds: data.seconds, keyboard: data.keyboard, mouse: data.mouse };
  } catch {
    return null;
  }
  return null;
}

export function validDuration(value: number): boolean {
  return Number.isSafeInteger(value * 1000) && Number.isInteger(value) && value >= 0;
}

// 只覆盖主动编辑的选项，两种设备各自保留最高成绩
function mergeSettings(local: Settings, stored: Settings, changes: Partial<Settings>): Settings {
  return {
    ...stored,
    ...changes,
    keyboard: Math.max(local.keyboard, stored.keyboard, changes.keyboard ?? 0),
    mouse: Math.max(local.mouse, stored.mouse, changes.mouse ?? 0),
  };
}

// 同步标签页设置，切换设备和重置测试不会写入旧配置
export function useKeyboardSettings() {
  const [settings, setSettings] = useState(defaults);

  // 写入前重新读取，避免覆盖尚未收到的其他标签页更新
  function save(changes: Partial<Settings>) {
    const stored = readSettings() ?? settings;
    const next = mergeSettings(settings, stored, changes);
    setSettings(next);
    try {
      const serialized = JSON.stringify(next);
      if (serialized !== JSON.stringify(stored)) localStorage.setItem(storageKey, serialized);
    } catch {
      // 存储不可用时保留本页成绩
    }
  }

  // 并发写入时将较高的本地纪录补回存储
  const sync = useEffectEvent(() => save({}));

  // 客户端恢复配置并订阅其他标签页的更改
  useEffect(() => {
    const id = requestAnimationFrame(() => sync());
    // 只响应当前工具的存储事件
    function onStorage(event: StorageEvent) {
      if (event.key === storageKey && event.newValue !== null) sync();
    }
    window.addEventListener('storage', onStorage);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return { settings, save };
}
