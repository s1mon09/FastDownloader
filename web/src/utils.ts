/**
 * 通用工具函数
 */

/** 类别对应的主题色，用于卡片 / 标签等 CSS 变量 */
export const CATEGORY_COLORS: Record<string, { color: string; glow: string }> =
  {
    language: { color: '#10b981', glow: 'rgba(16, 185, 129, 0.18)' },
    browser: { color: '#39d0d8', glow: 'rgba(57, 208, 216, 0.18)' },
    editor: { color: '#ffd43b', glow: 'rgba(255, 212, 59, 0.18)' },
    tool: { color: '#ff4d8d', glow: 'rgba(255, 77, 141, 0.18)' },
    cli: { color: '#a3e635', glow: 'rgba(163, 230, 53, 0.18)' },
    database: { color: '#60a5fa', glow: 'rgba(96, 165, 250, 0.18)' },
    runtime: { color: '#34d399', glow: 'rgba(52, 211, 153, 0.18)' },
    devops: { color: '#FF6B35', glow: 'rgba(255, 107, 53, 0.18)' },
    ai: { color: '#A855F7', glow: 'rgba(168, 85, 247, 0.18)' },
    security: { color: '#f43f5e', glow: 'rgba(244, 63, 94, 0.18)' },
    media: { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.18)' },
    network: { color: '#22d3ee', glow: 'rgba(34, 211, 238, 0.18)' },
    system: { color: '#a78bfa', glow: 'rgba(167, 139, 250, 0.18)' },
  };

/** 获取类别主题色，未知类别回退为青色 */
export function categoryTheme(category: string): {
  color: string;
  glow: string;
} {
  return CATEGORY_COLORS[category] ?? CATEGORY_COLORS.browser;
}

/** 将字节数格式化为人类可读的文件大小 */
export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '未知';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const idx = Math.min(i, units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  // 小于 1KB 时取整，否则保留一位小数
  const formatted = idx === 0 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted} ${units[idx]}`;
}

/**
 * 从下载 URL 中解析出真实文件名。
 *
 * 去掉查询串与锚点、取最后一段路径并解码百分号编码（如 Firefox 的
 * `Firefox%20Setup%20150.0.3.exe` → `Firefox Setup 150.0.3.exe`）。
 * 无法解析时返回空串，由调用方回退为占位文案。
 */
export function fileNameFromUrl(url: string | undefined | null): string {
  if (!url) return '';
  const clean = url.split('?')[0].split('#')[0];
  const base = clean.slice(clean.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(base);
  } catch {
    return base;
  }
}

/**
 * 生成校验 SHA256 的命令行（按平台）。
 *
 * Windows 用 PowerShell 的 Get-FileHash，macOS/Linux 用 shasum；
 * fileName 为空时用占位符「文件名」，避免给出指向错误文件的命令。
 */
export function buildVerifyCommand(platform: string, fileName: string): string {
  const name = fileName || '文件名';
  if (platform === 'windows') return `Get-FileHash "${name}" -Algorithm SHA256`;
  return `shasum -a 256 "${name}"`;
}
