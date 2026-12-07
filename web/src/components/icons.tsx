import type { ReactNode } from 'react';

/**
 * 站点统一图标集
 *
 * 全部使用 24×24 线性图标，通过 currentColor 继承文字颜色，
 * 由外层容器负责底色与强调色。图标均为装饰性（aria-hidden），
 * 可访问名称统一由相邻文字提供。
 */

type IconProps = {
  size?: number;
  className?: string;
};

const STROKE_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** 分类图标（key 与 CATEGORY_META 对齐，空串表示「全部软件」） */
const CATEGORY_ICONS: Record<string, ReactNode> = {
  all: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  language: (
    <>
      <path d="m9 7-5 5 5 5" />
      <path d="m15 7 5 5-5 5" />
    </>
  ),
  runtime: (
    <>
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" />
      <path d="M4 7.5 12 12l8-4.5" />
      <path d="M12 12v9" />
    </>
  ),
  editor: (
    <>
      <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="m13.5 6.5 4 4" />
    </>
  ),
  cli: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m7 9 3 3-3 3" />
      <path d="M13 15h4" />
    </>
  ),
  tool: (
    <>
      <path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5Z" />
      <path d="m15 5 4 4" />
    </>
  ),
  web: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.8 2.6 4.2 5.6 4.2 9S14.8 18.4 12 21c-2.8-2.6-4.2-5.6-4.2-9S9.2 5.6 12 3Z" />
    </>
  ),
  office: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M3 12h18" />
    </>
  ),
  devops: (
    <>
      <rect x="3" y="4" width="18" height="6" rx="2" />
      <rect x="3" y="14" width="18" height="6" rx="2" />
      <path d="M7 7h.01M7 17h.01" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
      <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>
  ),
  browser: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18" />
      <circle cx="6.5" cy="6.5" r=".6" fill="currentColor" stroke="none" />
      <circle cx="9" cy="6.5" r=".6" fill="currentColor" stroke="none" />
    </>
  ),
  network: (
    <>
      <circle cx="12" cy="5" r="2.5" />
      <circle cx="5" cy="19" r="2.5" />
      <circle cx="19" cy="19" r="2.5" />
      <path d="M12 7.5v4M10.4 13 6.4 17M13.6 13l4 4" />
    </>
  ),
  system: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  security: (
    <>
      <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  media: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="m10 9 5 3-5 3V9Z" />
    </>
  ),
  ai: (
    <>
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
    </>
  ),
};

/** 分类图标；未知分类回退为「全部软件」的网格图标 */
export function CategoryIcon({ category, size = 18, className }: IconProps & { category: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      {...STROKE_PROPS}
      aria-hidden="true"
      focusable="false"
    >
      {CATEGORY_ICONS[category] ?? CATEGORY_ICONS.all}
    </svg>
  );
}

/** 平台图标：Windows 四格 / Apple 苹果 / Linux 企鹅轮廓 */
export function PlatformIcon({ platform, size = 12, className }: IconProps & { platform: string }) {
  if (platform === 'windows') {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className={className}
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="3" y="4" width="8" height="7" rx="1" />
        <rect x="13" y="4" width="8" height="7" rx="1" />
        <rect x="3" y="13" width="8" height="7" rx="1" />
        <rect x="13" y="13" width="8" height="7" rx="1" />
      </svg>
    );
  }
  if (platform === 'macos') {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        className={className}
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
      >
        <path d="M12.6 6.1c.9-1.1 1.5-2.6 1.3-4.1-1.3.1-2.9.9-3.8 2-.8 1-1.5 2.5-1.3 4 1.4.1 2.9-.8 3.8-1.9Z" />
        <path d="M17.6 12.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.9-1.4-.1-2.8.8-3.5.8-.7 0-1.8-.8-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.3 2.9 2.3 1.2 0 1.6-.7 3.1-.7 1.4 0 1.8.7 3 .7 1.3 0 2.1-1.1 2.9-2.3.9-1.3 1.3-2.5 1.3-2.6-.1 0-2.7-1-2.7-3.6Z" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      {...STROKE_PROPS}
      strokeWidth={1.6}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M12 2.8c-1.9 0-3.1 1.5-3.1 3.2 0 .9.2 1.6.2 2.3 0 1.1-1 1.9-1.8 3.2-.8 1.5-.4 3 .8 3.9.8.7 1 1.7 1 2.8h5.8c0-1.1.2-2.1 1-2.8 1.2-.9 1.6-2.4.8-3.9-.8-1.3-1.8-2.1-1.8-3.2 0-.7.2-1.4.2-2.3 0-1.7-1.2-3.2-3.1-3.2Z" />
      <circle cx="10.5" cy="6.8" r=".7" fill="currentColor" stroke="none" />
      <circle cx="13.5" cy="6.8" r=".7" fill="currentColor" stroke="none" />
      <path d="m10.2 9 1.8 1.1L13.8 9" />
    </svg>
  );
}

/** 工具箱图标（key 与 ToolsPage 的 TOOLS id 对齐） */
const TOOL_ICONS: Record<string, ReactNode> = {
  text: (
    <>
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  encoding: (
    <>
      <path d="M4 8h12l-3-3M20 16H8l3 3" />
    </>
  ),
  json: (
    <>
      <path d="M8 4c-2 0-3 1-3 3v3c0 1.5-.7 2-2 2 1.3 0 2 .5 2 2v3c0 2 1 3 3 3" />
      <path d="M16 4c2 0 3 1 3 3v3c0 1.5.7 2 2 2-1.3 0-2 .5-2 2v3c0 2-1 3-3 3" />
    </>
  ),
  diff: (
    <>
      <rect x="3" y="4" width="7" height="16" rx="1.5" />
      <rect x="14" y="4" width="7" height="16" rx="1.5" />
      <path d="M5.5 9H8M5.5 13H8M16.5 9H19M16.5 13H19M16.5 17H19" />
    </>
  ),
  textinsight: (
    <>
      <path d="M4 6h16M4 10h10M4 14h16M4 18h7" />
    </>
  ),
  timestamp: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  hash: (
    <>
      <path d="M5 9h14M5 15h14M10 3 8 21M16 3l-2 18" />
    </>
  ),
  checksum: (
    <>
      <path d="M5 9h14M5 15h14M10 3 8 21M16 3l-2 18" />
      <path d="m8 12.5 2.3 2.3 5.2-5.2" />
    </>
  ),
  password: (
    <>
      <circle cx="8" cy="12" r="4" />
      <path d="M12 12h9M18 12v3M21 12v2" />
    </>
  ),
  jwt: (
    <>
      <rect x="3" y="7" width="18" height="10" rx="2" />
      <path d="M8 12h2M14 12h2" />
    </>
  ),
  regex: (
    <>
      <path d="M12 4v16M5 8l14 8M19 8 5 16" />
    </>
  ),
  uuid: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="11" r="2" />
      <path d="M6 16c.5-1.5 1.5-2 3-2s2.5.5 3 2M14 10h4M14 14h4" />
    </>
  ),
  convert: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.3-2-.8-1.2 0-2.5 1.5-2.5H17a4 4 0 0 0 4-4c0-5.2-4-9.5-9-9.5Z" />
      <circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  network: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.8 2.6 4.2 5.6 4.2 9S14.8 18.4 12 21c-2.8-2.6-4.2-5.6-4.2-9S9.2 5.6 12 3Z" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6" />
      <path d="M14 3v5h5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
      <path d="M16 14v-2a1.5 1.5 0 0 1 3 0v2" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m4 17 5-5 4 4 3-3 4 4" />
    </>
  ),
  qr: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM20 14h1M14 20h1M17 20h4M20 17v1" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V6l10-2v12" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="16" r="2" />
    </>
  ),
  unit: (
    <>
      <path d="M3 15 15 3l6 6L9 21l-6-6Z" />
      <path d="m7 11 2 2M10 8l2 2M13 5l2 2" />
    </>
  ),
  random: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="8" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="8" cy="16" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16" cy="16" r="1.2" fill="currentColor" stroke="none" />
    </>
  ),
  pomodoro: (
    <>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 2M9 3h6M12 3v2" />
    </>
  ),
};

/** 工具箱图标；未知工具回退为通用工具图标 */
export function ToolIcon({ tool, size = 18, className }: IconProps & { tool: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      {...STROKE_PROPS}
      aria-hidden="true"
      focusable="false"
    >
      {TOOL_ICONS[tool] ?? CATEGORY_ICONS.tool}
    </svg>
  );
}
