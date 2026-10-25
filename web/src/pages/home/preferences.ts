export type SortKey = 'default' | 'updated' | 'name' | 'size-asc' | 'size-desc';

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'default', label: '默认排序' },
  { key: 'updated', label: '最近更新' },
  { key: 'name', label: '名称 A-Z' },
  { key: 'size-asc', label: '体积 小→大' },
  { key: 'size-desc', label: '体积 大→小' },
];

const SORT_STORAGE_KEY = 'ms_sort_pref';
const PLATFORM_FILTER_KEY = 'ms_platform_filter';
const VERIFIED_FILTER_KEY = 'ms_verified_filter';

/** 读取持久化的排序偏好 */
export function readSortPref(): SortKey {
  try {
    const value = localStorage.getItem(SORT_STORAGE_KEY);
    if (value && SORT_OPTIONS.some((option) => option.key === value)) return value as SortKey;
  } catch {
    /* ignore */
  }
  return 'default';
}

/** 写入排序偏好 */
export function writeSortPref(key: SortKey): void {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, key);
  } catch {
    /* ignore */
  }
}

/** 读取「只看支持本机」偏好 */
export function readPlatformFilterPref(): boolean {
  try {
    return localStorage.getItem(PLATFORM_FILTER_KEY) === '1';
  } catch {
    return false;
  }
}

/** 写入「只看支持本机」偏好 */
export function writePlatformFilterPref(enabled: boolean): void {
  try {
    localStorage.setItem(PLATFORM_FILTER_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}

/** 读取“只看有官方校验和”偏好 */
export function readVerifiedFilterPref(): boolean {
  try {
    return localStorage.getItem(VERIFIED_FILTER_KEY) === '1';
  } catch {
    return false;
  }
}

/** 写入“只看有官方校验和”偏好 */
export function writeVerifiedFilterPref(enabled: boolean): void {
  try {
    localStorage.setItem(VERIFIED_FILTER_KEY, enabled ? '1' : '0');
  } catch {
    /* ignore */
  }
}
