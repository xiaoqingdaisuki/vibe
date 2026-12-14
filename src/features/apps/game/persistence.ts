/** 放置角色游戏：角色快照与战斗日志持久化 */

import type { Character, Item, LogEntry } from './types.ts';

const CHARACTER_KEY_PREFIX = 'game:v2:character:';
const LOGS_KEY_PREFIX = 'game:v2:logs:';
const LEGACY_STORAGE_KEY_PREFIX = 'game_character_';
const SESSION_KEY = 'game_session';
const LOGS_KEY_SUFFIX = '_logs';
const MAX_STORED_LOGS = 200;

// 判断值是否为普通对象
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// 在迁移前验证背包和装备的物品字段
function validItem(value: unknown): boolean {
  return (
    isRecord(value) &&
    ['equipment', 'chest', 'material', 'skill_book'].includes(String(value.type)) &&
    ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'transcendent'].includes(String(value.rarity)) &&
    ['id', 'name', 'description', 'rarity', 'type'].every((key) => typeof value[key] === 'string')
  );
}

// 校验值是否符合角色快照结构
function isCharacterSnapshot(value: unknown): value is Character {
  if (!isRecord(value) || !isRecord(value.stats) || !isRecord(value.equipment)) return false;
  const strings = ['username', 'name', 'class', 'createdAt'];
  const numbers = ['level', 'exp', 'expToNext', 'hp', 'maxHp', 'gold', 'lastActive'];
  if (
    strings.some((key) => typeof value[key] !== 'string') ||
    numbers.some((key) => typeof value[key] !== 'number' || !Number.isFinite(value[key]))
  )
    return false;
  if (!['warrior', 'mage', 'rogue'].includes(String(value.class))) return false;
  if (!Array.isArray(value.inventory) || !Array.isArray(value.skills)) return false;
  if (
    !value.inventory.every(validItem) ||
    Object.values(value.equipment).some((item) => item !== null && !validItem(item))
  )
    return false;
  if (value.skillUsage !== undefined && !isRecord(value.skillUsage)) return false;
  if (
    value.inventoryMax !== undefined &&
    (typeof value.inventoryMax !== 'number' || !Number.isFinite(value.inventoryMax))
  )
    return false;
  if (
    value.favorites !== undefined &&
    (!Array.isArray(value.favorites) || value.favorites.some((name) => typeof name !== 'string'))
  )
    return false;
  if (value.mythicChestCompensationGranted !== undefined && typeof value.mythicChestCompensationGranted !== 'boolean')
    return false;
  const stats = value.stats;
  return (
    ['str', 'dex', 'int', 'vit', 'luk'].every((key) => typeof stats[key] === 'number' && Number.isFinite(stats[key])) &&
    value.skills.every(
      (skill) =>
        isRecord(skill) &&
        typeof skill.skillId === 'string' &&
        typeof skill.level === 'number' &&
        Number.isFinite(skill.level),
    )
  );
}

// 校验值是否符合日志条目结构
function isLogEntry(value: unknown): value is LogEntry {
  return (
    isRecord(value) &&
    typeof value.timestamp === 'number' &&
    typeof value.text === 'string' &&
    typeof value.type === 'string'
  );
}

// 获取浏览器localStorage，隐私模式拒绝访问时返回null
function getBrowserStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// 根据用户名生成独立的角色存储键
export function getCharacterStorageKey(username: string): string {
  return `${CHARACTER_KEY_PREFIX}${encodeURIComponent(username)}`;
}

// 根据用户名生成独立的日志存储键
export function getLogsStorageKey(username: string): string {
  return `${LOGS_KEY_PREFIX}${encodeURIComponent(username)}`;
}

// 生成旧版可能碰撞的角色存储键
function getLegacyCharacterStorageKey(username: string): string {
  return `${LEGACY_STORAGE_KEY_PREFIX}${username}`;
}

// 生成旧版可能碰撞的日志存储键
function getLegacyLogsStorageKey(username: string): string {
  return `${LEGACY_STORAGE_KEY_PREFIX}${username}${LOGS_KEY_SUFFIX}`;
}

// 为旧版碰撞饰品ID补入名称维度
function migrateLegacyAccessoryId(item: Item): Item {
  const isLegacyId =
    /^(?:warrior|mage|rogue)_acc_\d{2}_(?:common|uncommon|rare|epic|legendary|mythic|transcendent)$/.test(item.id);
  if (item.slot !== 'accessory' || !isLegacyId) return item;
  const owner = item.classRequired ?? 'all';
  return {
    ...item,
    id: `${owner}_acc_legacy_${encodeURIComponent(item.name)}_${item.minLevel ?? 0}_${item.rarity}`,
  };
}

// 迁移角色快照中的旧版饰品ID
function migrateCharacterSnapshot(character: Character): Character {
  return {
    ...character,
    inventory: character.inventory.map(migrateLegacyAccessoryId),
    equipment: {
      weapon: character.equipment.weapon ? migrateLegacyAccessoryId(character.equipment.weapon) : null,
      armor: character.equipment.armor ? migrateLegacyAccessoryId(character.equipment.armor) : null,
      accessory: character.equipment.accessory ? migrateLegacyAccessoryId(character.equipment.accessory) : null,
    },
  };
}

// 从 localStorage 加载角色快照，无数据则返回 null
export function loadCharacterSnapshot(username: string, storage = getBrowserStorage()): Character | null {
  if (!storage) return null;

  try {
    const key = getCharacterStorageKey(username);
    const currentData = storage.getItem(key);
    const currentValue: unknown = currentData ? JSON.parse(currentData) : null;
    if (currentData !== null)
      return isCharacterSnapshot(currentValue) && currentValue.username === username
        ? migrateCharacterSnapshot(currentValue)
        : null;

    const legacyData = storage.getItem(getLegacyCharacterStorageKey(username));
    const legacyValue: unknown = legacyData ? JSON.parse(legacyData) : null;
    if (!isCharacterSnapshot(legacyValue) || legacyValue.username !== username) return null;

    const migrated = migrateCharacterSnapshot(legacyValue);
    try {
      storage.setItem(key, JSON.stringify(migrated));
    } catch {
      /* 保留可读取的旧档 */
    }
    return migrated;
  } catch {
    return null;
  }
}

// 区分首次创建角色和无法读取的存档，避免覆盖旧数据
export function inspectCharacter(username: string, storage = getBrowserStorage()) {
  if (!storage) return 'unavailable';
  try {
    const raw =
      storage.getItem(getCharacterStorageKey(username)) ?? storage.getItem(getLegacyCharacterStorageKey(username));
    if (raw === null) return 'missing';
    const character = loadCharacterSnapshot(username, storage);
    return character?.username === username ? character : 'corrupted';
  } catch {
    return 'unavailable';
  }
}

// 保存角色快照到 localStorage，附带 lastActive 时间戳
export function persistCharacter(
  character: Character,
  storage = getBrowserStorage(),
  now: () => number = Date.now,
): { snapshot: Character; saved: boolean } {
  const snapshot = { ...character, lastActive: now() };
  if (!storage) return { snapshot, saved: false };

  try {
    storage.setItem(getCharacterStorageKey(snapshot.username), JSON.stringify(snapshot));
  } catch {
    return { snapshot, saved: false };
  }
  try {
    storage.setItem(SESSION_KEY, JSON.stringify({ username: snapshot.username, lastLogin: snapshot.lastActive }));
  } catch {
    // 存储不可用或已满时仍允许游戏在内存中继续运行
  }

  return { snapshot, saved: true };
}
// 保留已有自动保存接口
export function saveCharacterSnapshot(
  character: Character,
  storage = getBrowserStorage(),
  now: () => number = Date.now,
): Character {
  return persistCharacter(character, storage, now).snapshot;
}
// 导出当前或旧版存档原文，方便恢复异常记录
export function rawCharacter(username: string): string | null {
  try {
    const storage = getBrowserStorage();
    return (
      storage?.getItem(getCharacterStorageKey(username)) ??
      storage?.getItem(getLegacyCharacterStorageKey(username)) ??
      null
    );
  } catch {
    return null;
  }
}

// 从 localStorage 加载持久化日志
export function loadPersistedLogs(username: string, storage = getBrowserStorage()): LogEntry[] {
  if (!storage) return [];

  try {
    const key = getLogsStorageKey(username);
    const currentData = storage.getItem(key);
    if (currentData !== null) {
      const currentValue: unknown = JSON.parse(currentData);
      return Array.isArray(currentValue) ? currentValue.filter(isLogEntry) : [];
    }

    const legacyData = storage.getItem(getLegacyLogsStorageKey(username));
    const legacyValue: unknown = legacyData ? JSON.parse(legacyData) : [];
    if (!Array.isArray(legacyValue)) return [];
    const migrated = legacyValue.filter(isLogEntry);
    storage.setItem(key, JSON.stringify(migrated));
    return migrated;
  } catch {
    return [];
  }
}

// 将日志保存到 localStorage，最多保留 MAX_STORED_LOGS 条
export function savePersistedLogs(username: string, logs: readonly LogEntry[], storage = getBrowserStorage()): void {
  if (!storage) return;

  try {
    storage.setItem(getLogsStorageKey(username), JSON.stringify(logs.slice(-MAX_STORED_LOGS)));
  } catch {
    // 日志持久化失败时不阻断游戏
  }
}

// 清空指定用户的持久化日志
export function clearPersistedLogs(username: string, storage = getBrowserStorage()): void {
  savePersistedLogs(username, [], storage);
}
