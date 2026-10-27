/**
 * 下载源偏好记忆
 *
 * 用户在下载弹窗里手动选过某个源（如华为云 / 官方原版）后，下次打开任意软件的
 * 下载弹窗都优先用同一类源，不必每次重新展开备用源再挑。
 *
 * 与 platform.ts / architecture.ts 的偏好保持一致：仅存 localStorage，读写失败静默降级。
 * 只在用户主动选择时写入，自动推荐的「推荐下载」不覆盖用户已有选择。
 */

const STORAGE_KEY = 'ms_mirror_pref';
/** 用户偏好变化事件：同页其它下载弹窗可即时同步 */
export const MIRROR_PREF_CHANGE_EVENT = 'mirror-pref-change';

/** 读取用户上次选择的下载源 id；未设置时返回 null */
export function readMirrorPref(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value && value.trim() ? value : null;
  } catch {
    /* localStorage 不可用（隐私模式等）时忽略 */
  }
  return null;
}

/** 记住用户选择的下载源 id */
export function rememberMirrorPref(sourceId: string): void {
  if (!sourceId) return;
  try {
    localStorage.setItem(STORAGE_KEY, sourceId);
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MIRROR_PREF_CHANGE_EVENT));
  }
}

/** 清除下载源偏好，恢复每次由服务端自动推荐 */
export function clearMirrorPref(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MIRROR_PREF_CHANGE_EVENT));
  }
}
