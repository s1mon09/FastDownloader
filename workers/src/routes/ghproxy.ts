import { Hono } from 'hono';
import type { Env } from '../types';
import { BROWSER_UA, extractFilename, sanitizeFilename } from './download';

/**
 * GitHub 加速代理路由
 *
 * 挂载于 `/api/gh`：
 * - GET /?url=<encoded GitHub URL>   流式代理 GitHub 资产 / raw 文件
 *
 * 用途：GitHub Releases 资产、raw 源码文件、源码归档在国内直连常常几 KB/s 甚至超时。
 * 本路由把请求经 Worker 中转，配合国内可达的 Cloudflare 边缘节点改善下载体验，
 * 并通过 `Range` 透传支持断点续传。
 *
 * 安全：仅允许 GitHub 自有域名（含资产重定向目标 *.githubusercontent.com），
 * 避免 Worker 沦为开放代理（SSRF）。校验同时作用于「用户传入 URL」与「fetch 跟随
 * 重定向后的最终 URL」。
 */
const gh = new Hono<{ Bindings: Env }>();

/** 精确允许的 GitHub 域名 */
const ALLOWED_EXACT_HOSTS = new Set(['github.com', 'www.github.com', 'codeload.github.com']);

/** 允许的域名后缀（GitHub 自有 CDN：raw / gist / release-assets / objects / media / assets） */
const ALLOWED_HOST_SUFFIXES = ['.githubusercontent.com', '.githubassets.com'];

/** 单次代理的响应头超时（毫秒）。仅作用于响应头阶段，不影响流式传输。 */
const UPSTREAM_HEADER_TIMEOUT_MS = 10000;

/**
 * 判断 host 是否属于允许代理的 GitHub 域名。
 * 导出以便单测直接校验白名单，无需发起网络请求。
 */
export function isAllowedGithubHost(host: string): boolean {
  const h = host.toLowerCase();
  if (ALLOWED_EXACT_HOSTS.has(h)) return true;
  return ALLOWED_HOST_SUFFIXES.some((suffix) => h.endsWith(suffix));
}

/**
 * 校验 URL 是否为允许代理的 GitHub 地址（仅 https + 域名白名单）。
 *
 * 仅允许 https：明文 http 链路存在被中间人篡改的风险，且 GitHub 自身也强制 https。
 * 导出以便单测覆盖。
 */
export function isAllowedGithubUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  return isAllowedGithubHost(url.hostname);
}

/** 避免循环或过长跳转链；每一跳都会重新校验协议与 GitHub 域名。 */
const MAX_GITHUB_REDIRECTS = 4;

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

async function fetchAllowedGithubUrl(url: string, init: RequestInit): Promise<Response> {
  let currentUrl = url;
  for (let redirects = 0; redirects <= MAX_GITHUB_REDIRECTS; redirects++) {
    if (!isAllowedGithubUrl(currentUrl)) throw new Error('forbidden_redirect');
    const response = await fetch(currentUrl, { ...init, redirect: 'manual' });
    if (!isRedirectStatus(response.status)) return response;

    const location = response.headers.get('Location');
    try {
      await response.body?.cancel();
    } catch {
      /* 释放重定向响应体失败不应跳过下一跳安全校验 */
    }
    if (!location) throw new Error('redirect_missing_location');

    let nextUrl: string;
    try {
      nextUrl = new URL(location, currentUrl).toString();
    } catch {
      throw new Error('forbidden_redirect');
    }
    if (!isAllowedGithubUrl(nextUrl)) throw new Error('forbidden_redirect');
    currentUrl = nextUrl;
  }
  throw new Error('redirect_limit_exceeded');
}

/**
 * GET /api/gh
 *
 * 查询参数：
 * - url:     必填，要加速的 GitHub 地址（需 URL 编码）
 * - inline=1: 可选，不附加 Content-Disposition: attachment（用于 <script src> 等场景）
 *
 * 响应：
 * - 200/206  流式转发上游内容（透传 Range / Content-Range / Content-Length / ETag）
 * - 400      缺少 url 或 url 非法
 * - 403      url 域名不在 GitHub 白名单内
 * - 429      触发限流
 * - 502      上游不可达或返回非 2xx
 */
gh.get('/', async (c) => {
  const target = c.req.query('url');
  if (!target) {
    return c.json({ error: 'missing_url', message: '缺少 url 参数' }, 400);
  }
  if (!isAllowedGithubUrl(target)) {
    return c.json(
      { error: 'forbidden_host', message: '仅支持 github.com 与 *.githubusercontent.com 域名' },
      403,
    );
  }

  // 限流：复用下载限流 binding，防止被当作免费 CDN 滥用
  if (c.env.DOWNLOAD_RATE_LIMIT) {
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    try {
      const result = await c.env.DOWNLOAD_RATE_LIMIT.limit({ key: `gh:${ip}` });
      if (!result.success) {
        return c.json({ error: 'rate_limited', message: 'Too many requests' }, 429);
      }
    } catch {
      // GitHub 代理同样不能在限流故障时退化为无保护的公共 CDN。
      c.header('Retry-After', '30');
      return c.json({ error: 'rate_limit_unavailable', message: 'Download protection is temporarily unavailable' }, 503);
    }
  }

  const range = c.req.header('range') ?? null;
  const upstreamHeaders: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Accept: '*/*',
  };
  if (range) upstreamHeaders['Range'] = range;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_HEADER_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetchAllowedGithubUrl(target, {
      method: 'GET',
      headers: upstreamHeaders,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'forbidden_redirect') {
      return c.json({ error: 'forbidden_host', message: '重定向目标不在允许域名内' }, 403);
    }
    return c.json({ error: 'upstream_error', message: '上游请求失败或超时' }, 502);
  } finally {
    clearTimeout(timer);
  }

  if (!(upstream.ok || upstream.status === 206)) {
    await upstream.body?.cancel();
    console.warn(`[gh] upstream ${upstream.status} for ${target}`);
    return c.json({ error: 'upstream_error', message: `上游返回 ${upstream.status}` }, 502);
  }

  // manual 重定向已逐跳校验；保留最终 URL 复核，兼容运行时可能填充的响应 URL。
  if (upstream.url && !isAllowedGithubUrl(upstream.url)) {
    await upstream.body?.cancel();
    console.warn(`[gh] redirect host rejected: ${upstream.url}`);
    return c.json({ error: 'forbidden_host', message: '重定向目标不在允许域名内' }, 403);
  }

  const filename = sanitizeFilename(extractFilename(target));
  const inline = c.req.query('inline') === '1';
  // inline=1 用于「原样显示内容」的场景（如 <script src>、raw 文本预览）。
  // 上游若是 github.com 的 HTML 页面，透传 Content-Type 会让本域名渲染任意 HTML，
  // 可被用于钓鱼 / 内容托管；故 inline 时强制 text/plain（配合 nosniff 更安全）。
  const upstreamContentType = upstream.headers.get('Content-Type') ?? 'application/octet-stream';
  const contentType = inline ? 'text/plain; charset=utf-8' : upstreamContentType;

  // 缓存策略：Release 资产与源码归档的内容不可变（URL 含 tag/commit），可放心长缓存；
  // 命中 Workers Cache 的请求由边缘直接返回、不执行 Worker，能显著节省每日请求额度。
  // raw 文本内容可变，保持短缓存。
  const targetHost = new URL(target).hostname;
  const immutableAsset =
    targetHost === 'codeload.github.com'
    || targetHost === 'release-assets.githubusercontent.com'
    || targetHost === 'objects.githubusercontent.com';
  // GitHub Release 资产与 codeload 归档内容不可变，直接缓存 24 小时；
  // 其余（raw 分支文件等）可能变动，保持 10 分钟。
  const cacheTtl = immutableAsset ? 86400 : 600;

  const responseHeaders: Record<string, string> = {
    'Content-Type': contentType,
    'Cache-Control': `public, max-age=${cacheTtl}`,
    'Accept-Ranges': 'bytes',
    'Access-Control-Expose-Headers': 'Content-Disposition, Content-Length, Content-Range',
  };
  if (!inline) {
    responseHeaders['Content-Disposition'] =
      `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
  }

  const contentLength = upstream.headers.get('Content-Length');
  const contentRange = upstream.headers.get('Content-Range');
  const etag = upstream.headers.get('ETag');
  if (contentLength !== null) responseHeaders['Content-Length'] = contentLength;
  if (contentRange !== null) responseHeaders['Content-Range'] = contentRange;
  if (etag !== null) responseHeaders['ETag'] = etag;

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
});

export default gh;
