/**
 * 最近浏览记录管理
 *
 * 使用 localStorage 持久化用户浏览过的软件 ID 列表，
 * 按最近访问排序，最多保留 12 条。
 */

const STORAGE_KEY = 'ms_recent_views';
const MAX_ITEMS = 12;

export interface RecentItem {
  id: string;
  name: string;
  category: string;
  visitedAt: number;
}

/** 从 localStorage 读取最近浏览列表 */
export function getRecentViews(): RecentItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data as RecentItem[];
  } catch {
    return [];
  }
}

/** 记录一次软件浏览，自动去重并按时间倒序排列 */
export function addRecentView(item: Omit<RecentItem, 'visitedAt'>): void {
  try {
    const list = getRecentViews();
    // 去重：移除已存在的同 id 条目
    const filtered = list.filter((it) => it.id !== item.id);
    // 新条目插入到头部
    const entry: RecentItem = { ...item, visitedAt: Date.now() };
    const updated = [entry, ...filtered].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    // 派发事件通知其他组件更新
    window.dispatchEvent(new CustomEvent('recent-views-change'));
  } catch {
    /* localStorage 不可用，静默处理 */
  }
}

/** 清空所有最近浏览记录 */
export function clearRecentViews(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('recent-views-change'));
  } catch {
    /* ignore */
  }
}

/** 格式化访问时间为相对时间文本 */
export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}
