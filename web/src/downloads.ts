/**
 * 下载历史记录管理
 *
 * 使用 localStorage 持久化用户点过的下载记录（软件、版本、平台、下载源），
 * 按最近下载排序，最多保留 20 条，便于用户快速找回上次下载的内容。
 * 结构与 favorites.ts / recent.ts 一致，便于复用 UI 样式。
 */

const STORAGE_KEY = 'ms_download_history';
const MAX_ITEMS = 20;

export interface DownloadRecord {
  /** 软件 ID */
  id: string;
  /** 软件名称 */
  name: string;
  /** 软件类别 */
  category: string;
  /** 下载的版本号 */
  version: string;
  /** 下载平台 */
  platform: string;
  /** 下载源名称，例如 "本平台镜像" */
  source: string;
  /** 下载时间戳 */
  downloadedAt: number;
}

/** 从 localStorage 读取下载历史 */
export function getDownloadHistory(): DownloadRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data as DownloadRecord[];
  } catch {
    return [];
  }
}

/**
 * 记录一次下载。
 * 去重规则：同一软件 + 同一平台只保留最新一条，避免重复点不同镜像源产生大量冗余记录。
 */
export function recordDownload(item: Omit<DownloadRecord, 'downloadedAt'>): void {
  try {
    const list = getDownloadHistory();
    const filtered = list.filter((it) => !(it.id === item.id && it.platform === item.platform));
    const entry: DownloadRecord = { ...item, downloadedAt: Date.now() };
    const updated = [entry, ...filtered].slice(0, MAX_ITEMS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('downloads-change'));
  } catch {
    /* localStorage 不可用，静默处理 */
  }
}

/** 清空所有下载历史 */
export function clearDownloadHistory(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('downloads-change'));
  } catch {
    /* ignore */
  }
}
