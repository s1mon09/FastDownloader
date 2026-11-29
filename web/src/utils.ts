/**
 * 通用工具函数
 */

/** 类别对应的主题色，用于卡片 / 标签等 CSS 变量 */
export const CATEGORY_COLORS: Record<string, { color: string; glow: string }> =
  {
    language: { color: '#4f7d55', glow: 'rgba(79, 125, 85, 0.18)' },
    browser: { color: '#d97757', glow: 'rgba(217, 119, 87, 0.18)' },
    editor: { color: '#c08a3e', glow: 'rgba(192, 138, 62, 0.18)' },
    tool: { color: '#c17a92', glow: 'rgba(193, 122, 146, 0.18)' },
    cli: { color: '#7a8b3f', glow: 'rgba(122, 139, 63, 0.18)' },
    database: { color: '#6a9bcc', glow: 'rgba(106, 155, 204, 0.18)' },
    runtime: { color: '#4f8a72', glow: 'rgba(79, 138, 114, 0.18)' },
    devops: { color: '#b06a4a', glow: 'rgba(176, 106, 74, 0.18)' },
    ai: { color: '#8b7bb8', glow: 'rgba(139, 123, 184, 0.18)' },
    security: { color: '#c0392b', glow: 'rgba(192, 57, 43, 0.18)' },
    media: { color: '#c08a3e', glow: 'rgba(192, 138, 62, 0.18)' },
    network: { color: '#6a9bcc', glow: 'rgba(106, 155, 204, 0.18)' },
    system: { color: '#8b7bb8', glow: 'rgba(139, 123, 184, 0.18)' },
    web: { color: '#2f8f9d', glow: 'rgba(47, 143, 157, 0.18)' },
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

/** 格式化 ISO 发行日期；日期-only 以本地中午解析，避免负时区显示成前一天。 */
export function formatReleaseDate(value: string | undefined, includeTime = false): string | null {
  if (!value) return null;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  let date: Date;
  if (dateOnly) {
    date = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12);
    if (
      date.getFullYear() !== Number(dateOnly[1])
      || date.getMonth() !== Number(dateOnly[2]) - 1
      || date.getDate() !== Number(dateOnly[3])
    ) return null;
  } else {
    date = new Date(value);
  }
  if (!Number.isFinite(date.getTime())) return null;
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  };
  if (includeTime && !dateOnly) {
    options.hour = '2-digit';
    options.minute = '2-digit';
  }
  return new Intl.DateTimeFormat('zh-CN', options).format(date);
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
