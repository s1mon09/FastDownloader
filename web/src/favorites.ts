/**
 * 软件收藏夹管理
 *
 * 使用 localStorage 持久化用户主动收藏的软件列表，
 * 按收藏时间倒序排列，最多保留 50 条。
 * 与 recent.ts 结构一致，便于复用 UI 样式。
 */

const STORAGE_KEY = 'ms_favorites';
const MAX_ITEMS = 50;

export interface FavoriteItem {
  id: string;
  name: string;
  category: string;
  favoritedAt: number;
  /** 收藏时的目录版本号；旧数据可能缺失，缺失时不做「有新版本」判定 */
  version?: string;
}

/** 从 localStorage 读取收藏列表 */
export function getFavorites(): FavoriteItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data as FavoriteItem[];
  } catch {
    return [];
  }
}

/** 判断某软件是否已收藏 */
export function isFavorite(id: string): boolean {
  return getFavorites().some((it) => it.id === id);
}

/** 收藏一个软件（已存在则忽略，新条目插入头部） */
export function addFavorite(item: Omit<FavoriteItem, 'favoritedAt'>): void {
  try {
    const list = getFavorites();
    if (list.some((it) => it.id === item.id)) return;
    const entry: FavoriteItem = { ...item, favoritedAt: Date.now() };
    const updated = [entry, ...list].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('favorites-change'));
  } catch {
    /* localStorage 不可用，静默处理 */
  }
}

/**
 * 补记某收藏条目记录的版本号（用户在收藏之后再次查看/下载了新版本时调用）。
 * 条目不存在或版本未变化时不写入，避免多余的 localStorage 写操作。
 */
export function updateFavoriteVersion(id: string, version: string): void {
  try {
    const list = getFavorites();
    const idx = list.findIndex((it) => it.id === id);
    if (idx < 0 || list[idx].version === version) return;
    list[idx] = { ...list[idx], version };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent('favorites-change'));
  } catch {
    /* ignore */
  }
}

/** 取消收藏某软件 */
export function removeFavorite(id: string): void {
  try {
    const list = getFavorites();
    const updated = list.filter((it) => it.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('favorites-change'));
  } catch {
    /* ignore */
  }
}

/** 切换收藏状态，返回切换后是否已收藏 */
export function toggleFavorite(item: Omit<FavoriteItem, 'favoritedAt'>): boolean {
  if (isFavorite(item.id)) {
    removeFavorite(item.id);
    return false;
  }
  addFavorite(item);
  return true;
}

/** 清空所有收藏 */
export function clearFavorites(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('favorites-change'));
  } catch {
    /* ignore */
  }
}
