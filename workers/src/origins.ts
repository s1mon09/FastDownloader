/**
 * CORS / 来源白名单工具
 *
 * 从 index.ts 抽出：既服务于全局 CORS 中间件，也服务于需要「仅允许网页来源」
 * 的写接口（如 /api/report）的服务端来源校验。
 */

/** 本地开发地址：仅在请求 host 为 localhost 时才并入白名单 */
export const DEV_ORIGINS = [
  'http://localhost:5173', // Vite dev
  'http://127.0.0.1:5173',
  'http://localhost:8787', // Wrangler dev
  'http://127.0.0.1:8787',
  'http://localhost:4173', // Vite preview
  'http://127.0.0.1:4173',
];

/** 内置生产来源白名单 */
export const DEFAULT_PRODUCTION_ORIGINS = [
  'https://mirror-download-station.pages.dev',
  // Pages 每次部署都会生成独立预览域名（形如 https://<hash>.mirror-download-station.pages.dev），
  // 用通配符覆盖，避免访问 / 分享预览链接时所有 API 请求被 CORS 拦截
  'https://*.mirror-download-station.pages.dev',
  'https://api.kodao.site',
  'https://kodao.site',
  'https://*.kodao.site',
];

/**
 * 判断某个 origin 是否命中白名单条目。
 *
 * 条目支持 `*` 通配符（匹配除 `/` 外的任意字符），用于覆盖 Pages 的分支/部署预览域名。
 * 含通配符的条目必须同时包含 `.`，避免把 `*`、`https://*` 这类过宽条目理解为「允许所有站点」。
 */
export function isOriginAllowed(origin: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    if (!pattern.includes('*')) return origin === pattern;
    if (!pattern.includes('.')) return false;
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '[^/]*');
    return new RegExp(`^${escaped}$`, 'i').test(origin);
  });
}

/**
 * 判断请求是否来自本地开发环境（host 为 localhost / 127.0.0.1 / IPv6 环回）。
 *
 * 仅本地请求才并入 DEV_ORIGINS：生产请求（host=api.kodao.site 等）即使未配置
 * ALLOWED_ORIGINS，也不会默认放行 localhost 开发源，避免开发源在线上被信任。
 */
export function isLocalRequest(reqUrl: string): boolean {
  try {
    const { hostname } = new URL(reqUrl);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '::1'
    );
  } catch {
    return false;
  }
}

/**
 * 解析允许的 origin 白名单（支持通配符）。
 * 显式配置 ALLOWED_ORIGINS 时以其为准；否则使用生产域名，仅本地请求额外并入开发地址。
 */
export function resolveAllowedOrigins(
  env: { ALLOWED_ORIGINS?: string },
  reqUrl: string,
): string[] {
  const configured = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (configured.length > 0) return configured;
  return isLocalRequest(reqUrl)
    ? [...DEFAULT_PRODUCTION_ORIGINS, ...DEV_ORIGINS]
    : [...DEFAULT_PRODUCTION_ORIGINS];
}