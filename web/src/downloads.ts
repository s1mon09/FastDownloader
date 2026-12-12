/**
 * 下载历史记录管理
 *
 * 使用 localStorage 持久化用户点过的下载记录（软件、版本、平台、下载源），
 * 按最近下载排序，最多保留 20 条，便于用户快速找回上次下载的内容。
 * 结构与 favorites.ts / recent.ts 一致，便于复用 UI 样式。
 */

const STORAGE_KEY = 'ms_download_history';
const MAX_ITEMS = 20;
let historyCache: DownloadRecord[] | null = null;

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

const DOWNLOAD_PLATFORMS = new Set(['windows', 'macos', 'linux']);

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

export function isDownloadRecord(value: unknown): value is DownloadRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const timestamp = record.downloadedAt;
  return isNonEmptyString(record.id, 200)
    && isNonEmptyString(record.name, 200)
    && isNonEmptyString(record.category, 80)
    && isNonEmptyString(record.version, 100)
    && typeof record.platform === 'string'
    && DOWNLOAD_PLATFORMS.has(record.platform)
    && isNonEmptyString(record.source, 120)
    && typeof timestamp === 'number'
    && Number.isFinite(timestamp)
    && timestamp >= 0
    && Number.isFinite(new Date(timestamp).getTime());
}

function normalizeDownloadRecords(value: unknown): DownloadRecord[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isDownloadRecord).slice(0, MAX_ITEMS);
}

/** 从 localStorage 读取下载历史 */
export function getDownloadHistory(): DownloadRecord[] {
  if (historyCache) return historyCache.slice();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    historyCache = normalizeDownloadRecords(data);
    return historyCache.slice();
  } catch {
    return [];
  }
}

/**
 * 读取某平台上「下载过」的软件 id 集合。
 * 装机清单用它给条目加一个小勾：换机时最想知道的是「这台机器上哪些已经取过」。
 * 记录只存在本机，换设备或清过缓存就为空，故仅作提示，不影响任何操作。
 */
export function getDownloadedIds(platform: string): Set<string> {
  try {
    return new Set(
      getDownloadHistory()
        .filter((record) => record.platform === platform)
        .map((record) => record.id),
    );
  } catch {
    return new Set();
  }
}

/**
 * 读取某平台上每个软件的「最近一次」下载版本（id → version）。
 * 队列用它区分「已下过同一版本」和「下过旧版」——后者仍值得再点一次，
 * 但先让用户知道手里的是哪一版，省得点开详情页比对。
 */
export function getDownloadedVersions(platform: string): Map<string, string> {
  const versions = new Map<string, string>();
  try {
    for (const record of getDownloadHistory()) {
      if (record.platform === platform && !versions.has(record.id)) {
        versions.set(record.id, record.version);
      }
    }
  } catch {
    /* localStorage 不可用：当作没有下载记录 */
  }
  return versions;
}

/**
 * 读取某软件「最近一次」下载记录的版本号。
 * 下载历史按最近下载倒序存储，故取第一条匹配的记录即可；无记录返回 null。
 *
 * 先按 id 精确匹配；目录里有近一半条目的 id 带版本号（如 vscode-1.127.0），
 * 发新版后 id 会变，此时退回到按名称匹配，避免「下载过」标记在升级后失效。
 * 同名但不同版本的条目共用标记，文案仍是本机实际下载过的版本号，不构成误导。
 */
export function getDownloadedVersion(id: string, name?: string): string | null {
  try {
    const list = getDownloadHistory();
    const exact = list.find((it) => it.id === id);
    if (exact) return exact.version;
    if (name) {
      const sameName = list.find((it) => it.name === name);
      if (sameName) return sameName.version;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 版本号比较：判断当前版本 current 是否严格新于用户已下载版本 downloaded。
 *
 * 规则（简单可靠，尽量不误报）：
 * 1. 规范化：去除首尾空白、前导 v/V，并丢弃构建元数据（`+` 之后的部分）。
 * 2. 按 `.` 与 `-` 切分，逐段以「数字段」比较（缺失段按 0）；数字段相同、
 *    一侧带非数字后缀（如 `-beta`）时，视为该侧更旧（预发布版本低于正式版）。
 * 3. 仅当 current 严格大于 downloaded 时返回 true；相等或更低返回 false，
 *    以此避免用户已装更高版本时被误报「有新版本」。
 * 4. 兜底：当两侧都解析不出任何数字段（如纯文字版本名）时，退化为
 *    「规范化后字符串不同即视为有更新」——这是最后手段，可能有误报。
 */
export function hasNewerVersion(downloaded: string, current: string): boolean {
  const normalize = (s: string): string =>
    (s ?? '').trim().replace(/^v/i, '').split('+')[0].trim();
  const a = normalize(downloaded);
  const b = normalize(current);
  if (a === b) return false;

  // 提取数字段：非数字段记为 null（如 beta、rc）
  const parse = (s: string): (number | null)[] =>
    s.split(/[.-]/).map((part) => {
      const m = part.match(/\d+/);
      return m ? Number(m[0]) : null;
    });

  const na = parse(a);
  const nb = parse(b);

  // 任一侧完全无数字段：退化为字符串不同即视为有更新
  if (!na.some((n) => n !== null) || !nb.some((n) => n !== null)) return true;

  const len = Math.max(na.length, nb.length);
  for (let i = 0; i < len; i++) {
    const x = i < na.length ? na[i] : 0; // 缺失段按 0
    const y = i < nb.length ? nb[i] : 0;
    if (x === null && y === null) continue;
    // downloaded 带非数字后缀（预发布），同数字段下视为更旧 → current 更新
    if (x === null) return true;
    // current 带非数字后缀（预发布），视为更旧 → 不算有更新
    if (y === null) return false;
    if (x !== y) return y > x;
  }
  return false;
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
    historyCache = updated;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('downloads-change'));
  } catch {
    /* localStorage 不可用，静默处理 */
  }
}

/** 清空所有下载历史 */
export function clearDownloadHistory(): void {
  try {
    historyCache = [];
    localStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('downloads-change'));
  } catch {
    /* ignore */
  }
}

// 其他标签页或备份导入修改本机数据时，避免复用旧缓存。
if (typeof window !== 'undefined') {
  const invalidate = () => { historyCache = null; };
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null) invalidate();
  });
  window.addEventListener('downloads-change', invalidate);
}
