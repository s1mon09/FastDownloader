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
  // 仅信任正式前端域名；预览部署应通过 ALLOWED_ORIGINS 显式授权，避免任意 Pages 子域
  // 或未来新建的 kodao.site 子域自动获得写接口的浏览器来源信任。
  'https://kodao.site',
  'https://www.kodao.site',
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
 *
 * wrangler dev 会因为 wrangler.toml 里的 [[routes]] 把请求 URL 的 host 改写成
 * api.kodao.site（即使实际运行在 127.0.0.1:8787），此时必须同时参考原始 Host
 * 请求头，否则本地开发拿不到 CORS 响应头、前端会表现为「无法连接后端服务」。
 */
export function isLocalRequest(
  reqUrl: string,
  hostHeader?: string | null,
  cfRay?: string | null,
): boolean {
  // 生产请求必经 Cloudflare 边缘，一定带 cf-ray；本地 wrangler dev 没有该头。
  // 这一条最可靠：wrangler dev 绑定自定义域名路由时，会把 URL 与 Host 都改写成
  // api.kodao.site，连 new URL() 的解析结果也被重写，只有 cf-ray 缺失能区分本地。
  if (cfRay === null || cfRay === '') return true;
  if (cfRay) return false;

  if (LOCAL_URL_RE.test(reqUrl)) return true;

  const header = (hostHeader ?? '').trim().toLowerCase();
  if (!header) return false;
  // Host 头可能是 "127.0.0.1:8787" 或 "[::1]:8787"
  const bare = header.startsWith('[')
    ? header.slice(1, header.indexOf(']'))
    : header.split(':')[0];
  return isLocalHostname(bare);
}

const LOCAL_URL_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i;

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1'
  );
}

/**
 * 解析允许的 origin 白名单（支持通配符）。
 * 显式配置 ALLOWED_ORIGINS 时以其为准；否则使用生产域名，仅本地请求额外并入开发地址。
 */
export function resolveAllowedOrigins(
  env: { ALLOWED_ORIGINS?: string },
  reqUrl: string,
  hostHeader?: string | null,
  cfRay?: string | null,
): string[] {
  const configured = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const base = configured.length > 0 ? configured : DEFAULT_PRODUCTION_ORIGINS;
  // 本地开发额外并入 5173/4173 等开发地址：本地请求必然没有 cf-ray，
  // 生产请求必经边缘（一定带 cf-ray），因此不会把开发源带入线上白名单。
  return isLocalRequest(reqUrl, hostHeader, cfRay) ? [...base, ...DEV_ORIGINS] : [...base];
}
