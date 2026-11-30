/**
 * 本机个人数据导出 / 导入
 *
 * 站点没有账号体系，收藏、下载历史、最近浏览与设备偏好都存在 localStorage。
 * 这里提供统一的 JSON 备份格式，便于换浏览器或换设备时迁移，也方便用户
 * 自行备份/恢复。导入只接受已知键与合法结构，未知或损坏字段会被跳过。
 */

import { isDownloadRecord } from './downloads';

const PROFILE_APP = 'mirror-station';
export const PROFILE_VERSION = 1;

/** 参与导出的 localStorage 键 */
export const PROFILE_KEYS = {
  favorites: 'ms_favorites',
  downloads: 'ms_download_history',
  recentViews: 'ms_recent_views',
  platform: 'ms_platform_pref',
  architecture: 'ms_architecture_pref',
  theme: 'ms_theme',
  searchHistory: 'mirror_station_search_history',
  sort: 'ms_sort_pref',
  platformFilter: 'ms_platform_filter',
} as const;

export interface ProfileFile {
  app: typeof PROFILE_APP;
  version: number;
  exportedAt: string;
  /** 键 → 原始字符串值，保持 localStorage 原貌便于无损恢复 */
  data: Record<string, string>;
}

/** 导入结果统计 */
export interface ProfileImportResult {
  imported: number;
  skipped: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 各键的合法性校验：只写入结构正确的值，避免坏数据破坏页面状态 */
const VALIDATORS: Record<string, (value: string) => boolean> = {
  [PROFILE_KEYS.favorites]: (v) => {
    try {
      const arr = JSON.parse(v);
      return Array.isArray(arr) && arr.every((x) => isPlainObject(x) && typeof x.id === 'string');
    } catch {
      return false;
    }
  },
  [PROFILE_KEYS.downloads]: (v) => {
    try {
      const arr = JSON.parse(v);
      return Array.isArray(arr) && arr.every(isDownloadRecord);
    } catch {
      return false;
    }
  },
  [PROFILE_KEYS.recentViews]: (v) => {
    try {
      const arr = JSON.parse(v);
      return Array.isArray(arr) && arr.every((x) => isPlainObject(x) && typeof x.id === 'string');
    } catch {
      return false;
    }
  },
  [PROFILE_KEYS.searchHistory]: (v) => {
    try {
      const arr = JSON.parse(v);
      return Array.isArray(arr) && arr.every((x) => typeof x === 'string');
    } catch {
      return false;
    }
  },
  [PROFILE_KEYS.platform]: (v) => ['windows', 'macos', 'linux'].includes(v),
  [PROFILE_KEYS.architecture]: (v) => /^[a-z0-9_-]{1,16}$/i.test(v),
  [PROFILE_KEYS.theme]: (v) => ['light', 'dark', 'system'].includes(v),
  [PROFILE_KEYS.sort]: (v) => /^[a-z-]{1,20}$/i.test(v),
  [PROFILE_KEYS.platformFilter]: (v) => v === '0' || v === '1',
};

/** 收集当前本机数据，生成可下载的备份对象 */
export function buildProfileExport(): ProfileFile {
  const data: Record<string, string> = {};
  for (const key of Object.values(PROFILE_KEYS)) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null) data[key] = value;
    } catch {
      /* localStorage 不可用时不导出该项 */
    }
  }
  return {
    app: PROFILE_APP,
    version: PROFILE_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
}

/** 触发浏览器下载备份文件，返回文件名 */
export function exportProfileFile(): string {
  const payload = buildProfileExport();
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const filename = `mirror-station-backup-${date}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 立即回收可能导致部分浏览器下载中断，延迟释放更稳妥
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return filename;
}

/**
 * 从备份文件文本恢复本机数据。
 *
 * @throws 传入文本不是合法备份文件时抛出带说明的错误
 */
export function importProfileText(text: string): ProfileImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON');
  }
  if (!isPlainObject(parsed) || parsed.app !== PROFILE_APP || !isPlainObject(parsed.data)) {
    throw new Error('不是本站的备份文件');
  }
  const version = parsed.version;
  if (typeof version !== 'number' || version > PROFILE_VERSION) {
    throw new Error('备份版本过新，请先升级页面');
  }

  let imported = 0;
  let skipped = 0;
  for (const [key, raw] of Object.entries(parsed.data)) {
    const validate = VALIDATORS[key];
    if (!validate || typeof raw !== 'string' || !validate(raw)) {
      skipped += 1;
      continue;
    }
    try {
      localStorage.setItem(key, raw);
      imported += 1;
    } catch {
      skipped += 1;
    }
  }
  if (imported > 0 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('downloads-change'));
    window.dispatchEvent(new CustomEvent('favorites-change'));
    window.dispatchEvent(new CustomEvent('recent-views-change'));
  }
  return { imported, skipped };
}
