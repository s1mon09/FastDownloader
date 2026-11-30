/**
 * 软件目录会话缓存
 *
 * 首页与全局命令面板共用同一份 sessionStorage 缓存（key: ms_catalog_cache，TTL 5 分钟），
 * 避免两处各存一份导致数据不一致，也减少重复请求。
 */

import type { SoftwareEntry } from './types';

const CATALOG_CACHE_KEY = 'ms_catalog_cache';
const CATALOG_CACHE_TTL = 5 * 60 * 1000; // 5 分钟

/** 从 sessionStorage 读取缓存的目录数据，过期或异常返回 null */
export function readCachedCatalog(): SoftwareEntry[] | null {
  try {
    const raw = sessionStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (!Number.isFinite(ts) || Date.now() - ts > CATALOG_CACHE_TTL || !Array.isArray(data)) return null;
    const valid = data.filter((item): item is SoftwareEntry => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
      const entry = item as Partial<SoftwareEntry>;
      return typeof entry.id === 'string'
        && typeof entry.name === 'string'
        && typeof entry.description === 'string'
        && typeof entry.category === 'string'
        && typeof entry.version === 'string'
        && typeof entry.originalUrl === 'string'
        && typeof entry.mirrorUrl === 'string'
        && typeof entry.vendor === 'string'
        && typeof entry.homepage === 'string'
        && typeof entry.sha256 === 'string'
        && typeof entry.size === 'number'
        && Number.isFinite(entry.size)
        && Array.isArray(entry.platforms)
        && entry.platforms.every((platform) => platform === 'windows' || platform === 'macos' || platform === 'linux');
    });
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

/** 写入目录数据到 sessionStorage（容量不足或不可用时静默忽略） */
export function writeCachedCatalog(data: SoftwareEntry[]): void {
  try {
    sessionStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    /* sessionStorage 满了或不可用，忽略 */
  }
}
