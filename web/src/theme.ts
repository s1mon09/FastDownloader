/**
 * 主题偏好管理：浅色 / 深色 / 跟随系统。
 *
 * 偏好持久化于 localStorage['ms_theme']，实际生效主题写到 <html data-theme>，
 * 由 styles.css 的 :root[data-theme='dark'] 覆盖对应令牌。
 * 首屏防闪烁引导见 public/theme-init.js（与本文件逻辑保持一致）。
 */

export type ThemePref = 'light' | 'dark' | 'system';

/** localStorage 存储键 */
const STORAGE_KEY = 'ms_theme';

/** 深浅主题对应的 <meta name="theme-color"> 底色（与 styles.css 的 --bg-base 对齐） */
const THEME_COLOR: Record<'light' | 'dark', string> = {
  light: '#f6f4ee',
  dark: '#1b1917',
};

/** 读取用户主题偏好，缺省为跟随系统 */
export function getThemePref(): ThemePref {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // localStorage 不可用时回退默认值
  }
  return 'system';
}

/** 将偏好解析为实际生效的主题 */
export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref === 'system') {
    return typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return pref;
}

/** 应用主题：同步 documentElement 的 data-theme / colorScheme 与 theme-color 元信息 */
export function applyTheme(): void {
  const resolved = resolveTheme(getThemePref());
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOR[resolved]);
}

/** 设置主题偏好并立即应用 */
export function setThemePref(pref: ThemePref): void {
  try {
    localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // 无法持久化时仍应用于当前会话
  }
  applyTheme();
}

/**
 * 监听系统配色变化：仅当偏好为 system 时重新应用主题。
 * 返回取消监听的函数。可选回调用于通知外部（如 React 状态）已解析的主题。
 */
export function watchSystemTheme(cb?: (theme: 'light' | 'dark') => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => {
    if (getThemePref() !== 'system') return;
    const resolved = resolveTheme('system');
    applyTheme();
    cb?.(resolved);
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }
  const legacyMq = mq as MediaQueryList & {
    addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
    removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  };
  legacyMq.addListener?.(onChange);
  return () => legacyMq.removeListener?.(onChange);
}
