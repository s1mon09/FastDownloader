import { Hono } from 'hono';
import type { Env, SoftwareEntry, Platform } from '../types';
import catalogData from '../data/catalog.json';
import { getSyncedCatalog, replaceVars } from '../sync';

/**
 * 代理下载路由
 *
 * 挂载于 `/download`：
 * - GET /:softwareId   流式代理下载（多源回退）
 *
 * 实现：
 * - 依次尝试：官方源 → 清华镜像 → 中科大镜像，首个成功（2xx/3xx）的源用于流式转发
 * - 设置 Content-Disposition: attachment、Cache-Control: public, max-age=86400、正确的 Content-Type
 * - 透传 Range 请求头支持断点续传（透传上游 206 Partial Content 状态码）
 * - 所有源均失败返回 502，超时（10s/源）返回 504
 */
const download = new Hono<{ Bindings: Env }>();

const catalog = catalogData as SoftwareEntry[];

/** 路径映射规则：匹配 originalUrl 前缀 → 替换为镜像站前缀 */
interface PathRule {
  match: string;
  replace: string;
}

/** 华为云镜像站路径映射规则 */
const HUAWEI_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirrors.huaweicloud.com/rustup' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirrors.huaweicloud.com/nodejs' },
  { match: 'https://go.dev/dl', replace: 'https://mirrors.huaweicloud.com/golang' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirrors.huaweicloud.com/python' },
  { match: 'https://download-installer.cdn.mozilla.net/pub/firefox/releases', replace: 'https://mirrors.huaweicloud.com/mozilla/firefox/releases' },
];

/** 南京大学镜像站路径映射规则 */
const NJU_RULES: PathRule[] = [
  { match: 'https://static.rust-lang.org/rustup', replace: 'https://mirror.nju.edu.cn/rustup' },
  { match: 'https://nodejs.org/dist', replace: 'https://mirror.nju.edu.cn/nodejs-release' },
  { match: 'https://go.dev/dl', replace: 'https://mirror.nju.edu.cn/golang' },
  { match: 'https://www.python.org/ftp/python', replace: 'https://mirror.nju.edu.cn/python' },
];

/**
 * 下载代理目标域名白名单。
 *
 * 仅允许访问已知的软件官方源与镜像站，防止 Worker 被用作开放代理。
 * 若 catalog 新增软件需从新域名下载，必须在此处同步添加。
 */
const ALLOWED_DOWNLOAD_HOSTS = new Set<string>([
  // 官方源
  'www.python.org',
  'nodejs.org',
  'go.dev',
  'static.rust-lang.org',
  'download.oracle.com',
  'download-installer.cdn.mozilla.net',
  'download.mozilla.org',
  'update.code.visualstudio.com',
  'vscode.download.prss.microsoft.com',
  'download.jetbrains.com',
  'github.com',
  'objects.githubusercontent.com',
  'codeload.github.com',
  'desktop.githubusercontent.com',
  'raw.githubusercontent.com',
  'npmjs.com',
  'registry.npmjs.org',
  'downloads.gradle.org',
  'services.gradle.org',
  'dl.google.com',
  'storage.googleapis.com',
  'ftp.osuosl.org',
  'mirrors.edge.kernel.org',
  'cdn.jsdelivr.net',
  // 镜像站
  'mirrors.huaweicloud.com',
  'mirror.nju.edu.cn',
  'mirrors.tuna.tsinghua.edu.cn',
  'mirrors.ustc.edu.cn',
]);

/**
 * 校验 URL 的 host 是否在白名单内。
 * 抛出 Error 表示不允许的域名，调用方应返回 403。
 */
function assertAllowedHost(url: string): void {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error('invalid_url');
  }
  if (!ALLOWED_DOWNLOAD_HOSTS.has(host)) {
    throw new Error(`host_not_allowed:${host}`);
  }
}

/** 将规则应用到 originalUrl，返回镜像站 URL；无匹配规则返回 null */
function applyRules(originalUrl: string, rules: PathRule[]): string | null {
  for (const rule of rules) {
    if (originalUrl.startsWith(rule.match)) {
      return originalUrl.replace(rule.match, rule.replace);
    }
  }
  return null;
}

/**
 * 构建候选下载源列表（按优先级排序，多源回退提升可用性）：
 * 1. 官方 originalUrl
 * 2. 华为云镜像（对 CDN 友好，CF Workers 可访问性最高）
 * 3. 南京大学镜像
 */
function getCandidateUrls(originalUrl: string): string[] {
  const urls = [originalUrl];
  const seen = new Set([originalUrl]);
  const ruleSets = [HUAWEI_RULES, NJU_RULES];
  for (const rules of ruleSets) {
    const mirror = applyRules(originalUrl, rules);
    if (mirror && !seen.has(mirror)) {
      urls.push(mirror);
      seen.add(mirror);
    }
  }
  return urls;
}

/**
 * 从 URL 提取最后一段作为文件名（URL 解码后）
 */
function extractFilename(url: string): string {
  try {
    const urlObj = new URL(url);
    const segments = urlObj.pathname.split('/').filter(Boolean);
    const lastSegment = segments.pop() || 'download';
    return decodeURIComponent(lastSegment);
  } catch {
    const segments = url.split('/').filter(Boolean);
    const lastSegment = segments.pop() || 'download';
    try {
      return decodeURIComponent(lastSegment);
    } catch {
      return lastSegment;
    }
  }
}

/**
 * 清洗文件名：移除控制字符（CR/LF/Tab/NULL）、路径分隔符与引号，
 * 防止 Content-Disposition 头注入与异常解析。
 * 长度截断到 200 字符避免异常长文件名。
 */
function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\r\n\t\x00-\x1f"\\/]/g, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .slice(0, 200);
  return cleaned || 'download';
}

/**
 * 根据文件扩展名推断 Content-Type
 */
function guessContentType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.exe')) return 'application/octet-stream';
  if (lower.endsWith('.msi')) return 'application/x-msi';
  if (lower.endsWith('.dmg')) return 'application/x-apple-diskimage';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'application/gzip';
  if (lower.endsWith('.pkg')) return 'application/octet-stream';
  return 'application/octet-stream';
}

/**
 * 在 catalog 中按 id 查找软件条目
 */
function findSoftware(list: SoftwareEntry[], id: string): SoftwareEntry | undefined {
  return list.find((s) => s.id === id);
}

/**
 * 根据平台参数选择下载 URL
 *
 * 优先级：
 *   1. platformUrls[platform]（同步器填充的多平台 URL）
 *   2. originalUrl（向后兼容，默认 Windows）
 */
function resolveDownloadUrl(software: SoftwareEntry, platform: string | null): string {
  const validPlatforms: Platform[] = ['windows', 'macos', 'linux'];
  if (platform && validPlatforms.includes(platform as Platform)) {
    const p = platform as Platform;
    const url = software.platformUrls?.[p];
    if (url) return replaceVars(url, software.version);
  }
  // 回退到 originalUrl（向后兼容）
  return software.originalUrl;
}

/** 单个候选源的尝试结果 */
interface FetchAttempt {
  url: string;
  ok: boolean;
  status?: number;
  error?: string;
}

/** 单个候选源并发请求的超时时间（毫秒）。仅作用于响应头阶段，不影响流式传输。 */
const SOURCE_HEADER_TIMEOUT_MS = 8000;

/**
 * 并行竞争所有候选源，首个返回 2xx/206 的源胜出，其余立即取消。
 *
 * 相比顺序回退，并行竞争将最坏情况下的回退延迟从 N × timeout 压缩为 1 × timeout，
 * 对首源不可达/被墙的场景有显著提速。使用 Promise.any 实现：
 *   - 任一源 fulfilled → 返回该响应，其余源通过 AbortController 取消
 *   - 全部 rejected → 返回 null，所有失败原因已收集到 out
 *
 * 注意：超时仅作用于响应头阶段。一旦响应头到达，超时定时器被清除，
 * 后续流式传输不再受超时控制（大文件下载需要充足时间）。
 */
async function raceSources(
  urls: string[],
  range: string | null,
  out: FetchAttempt[],
): Promise<Response | null> {
  if (urls.length === 0) return null;

  // 每个源独立的 AbortController，便于取消未胜出的请求
  const controllers = urls.map(() => new AbortController());
  // 每个源独立的超时定时器
  const timeouts = urls.map((_, i) =>
    setTimeout(() => controllers[i].abort(), SOURCE_HEADER_TIMEOUT_MS),
  );

  // 胜出者索引：用于在 catch 中区分"被取消（已有胜出者）"与"真实失败"
  let winnerIndex = -1;

  const tryOne = async (url: string, i: number): Promise<Response> => {
    try {
      const headers: Record<string, string> = {
        // 伪装常见浏览器 User-Agent，避免部分源拦截无 UA / Cloudflare Workers 请求
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/octet-stream,*/*;q=0.8',
      };
      if (range) headers['Range'] = range;
      const res = await fetch(url, { method: 'GET', headers, signal: controllers[i].signal });
      // 2xx 或 206（部分内容）视为成功，3xx 重定向由 fetch 自动跟随
      if (res.ok || res.status === 206) {
        out.push({ url, ok: true, status: res.status });
        return res;
      }
      // 非 2xx 释放响应体并视为失败
      res.body?.cancel();
      out.push({ url, ok: false, status: res.status });
      throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      // 已有胜出者导致的取消，静默失败（不记录污染诊断信息）
      if (winnerIndex !== -1) throw e;
      if (controllers[i].signal.aborted) {
        out.push({ url, ok: false, error: 'timeout' });
      } else {
        out.push({ url, ok: false, error: e instanceof Error ? e.message : String(e) });
      }
      throw e;
    }
  };

  try {
    // Promise.any：第一个 fulfilled 的胜出；全部 rejected 时抛出 AggregateError
    const winner = await Promise.any(
      urls.map((url, i) =>
        tryOne(url, i).then((res) => {
          winnerIndex = i;
          return { res, index: i };
        }),
      ),
    );

    // 取消所有未胜出的请求，释放网络资源
    controllers.forEach((c, i) => {
      if (i !== winner.index) c.abort();
    });

    return winner.res;
  } catch {
    // 所有源均失败
    return null;
  } finally {
    timeouts.forEach(clearTimeout);
  }
}

/**
 * GET /download/:softwareId
 *
 * 多源并行竞争流式代理下载流程：
 * 1. 查找 catalog，找不到返回 404
 * 2. 校验下载 URL host 在白名单内（防 SSRF / 开放代理）
 * 3. 并行请求所有候选源（官方 → 华为云 → 南大），首个返回 2xx/206 的源胜出，
 *    其余立即取消。相比顺序回退，最坏情况延迟从 N × timeout 降至 1 × timeout。
 * 4. 设置正确的 Content-Disposition / Cache-Control / Content-Type
 * 5. 透传 Range 请求头支持断点续传
 * 6. 所有源均失败返回 502（响应体不泄露内部 URL，仅记录到日志）
 */
download.get('/:softwareId', async (c) => {
  const softwareId = c.req.param('softwareId');
  const range = c.req.header('range') ?? null;
  const platform = c.req.query('platform') ?? null;

  // 速率限制：每 IP 每分钟最多 60 次下载请求，防止滥用
  // 使用 Cloudflare 原生 RateLimit binding：
  //   - 原子计数，修复 KV get+put 非原子导致的并发绕过
  //   - 零 KV 读写消耗（KV 免费版每日仅 1000 次写入，此前每次下载消耗 1 次）
  // binding 未配置（如本地 wrangler dev 未声明）时跳过限流
  if (c.env.DOWNLOAD_RATE_LIMIT) {
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    try {
      const result = await c.env.DOWNLOAD_RATE_LIMIT.limit({ key: `dl:${ip}` });
      if (!result.success) {
        return c.json({ error: 'rate_limited', message: 'Too many download requests' }, 429);
      }
    } catch {
      // 限流服务故障时放行（fail-open），避免可用性受损
    }
  }

  // 1. 查找 catalog（优先同步后的目录，含多平台 URL）
  const syncedCatalog = await getSyncedCatalog(c.env, catalog as SoftwareEntry[]);
  const software = findSoftware(syncedCatalog, softwareId);
  if (!software) {
    return c.json({ error: 'not_found', message: 'Software not found' }, 404);
  }

  // 2. 根据平台参数解析下载 URL
  const downloadUrl = resolveDownloadUrl(software, platform);

  // 3. 域名白名单校验：防止 Worker 被用作开放代理访问任意 URL
  try {
    assertAllowedHost(downloadUrl);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    console.warn(`[download] host rejected: ${msg} (software=${softwareId})`);
    return c.json({ error: 'forbidden_host', message: 'Download host not allowed' }, 403);
  }

  const candidateUrls = getCandidateUrls(downloadUrl);
  // 所有候选源都必须通过白名单（镜像站 URL 也应已在白名单内）
  for (const u of candidateUrls) {
    try {
      assertAllowedHost(u);
    } catch {
      console.warn(`[download] candidate host rejected: ${u}`);
      return c.json({ error: 'forbidden_host', message: 'Download host not allowed' }, 403);
    }
  }

  const rawFilename = extractFilename(downloadUrl);
  const filename = sanitizeFilename(rawFilename);

  // 4. 并行竞争所有候选源，收集每个源的尝试结果用于内部诊断
  const attempts: FetchAttempt[] = [];
  const upstreamRes = await raceSources(candidateUrls, range, attempts);

  if (!upstreamRes) {
    // 仅记录到日志，不向客户端泄露上游 URL 与错误细节
    console.error(`[download] all sources failed for ${softwareId}:`, JSON.stringify(attempts));
    return c.json(
      {
        error: 'upstream_error',
        message: 'All download sources failed',
      },
      502,
    );
  }

  // 5. 构建响应头
  // 对于已知二进制文件类型（exe/msi/dmg/zip 等），优先使用本地推断的 Content-Type，
  // 避免上游镜像返回带 charset 的 Content-Type（如 application/octet-stream;charset=UTF-8）
  const localContentType = guessContentType(filename);
  const isBinary = localContentType === 'application/octet-stream'
    || localContentType === 'application/x-msi'
    || localContentType === 'application/x-apple-diskimage'
    || localContentType === 'application/zip'
    || localContentType === 'application/gzip';
  const contentType = isBinary
    ? localContentType
    : upstreamRes.headers.get('Content-Type') || localContentType;
  const contentLength = upstreamRes.headers.get('Content-Length');
  const etag = upstreamRes.headers.get('ETag');
  const contentRange = upstreamRes.headers.get('Content-Range');

  const responseHeaders: Record<string, string> = {
    'Content-Type': contentType,
    // filename 已经过 sanitizeFilename 清洗（移除 CR/LF/Tab/引号/路径分隔符）
    // 同时提供 RFC 5987 编码的 filename* 以支持非 ASCII 字符
    'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Cache-Control': 'public, max-age=86400',
    'Accept-Ranges': 'bytes',
    // 暴露 Content-Disposition 给前端 JS 读取（跨域时默认不可见）
    'Access-Control-Expose-Headers': 'Content-Disposition, Content-Length, Content-Range',
  };

  if (contentLength !== null) {
    responseHeaders['Content-Length'] = contentLength;
  }
  if (etag !== null) {
    responseHeaders['ETag'] = etag;
  }
  if (contentRange !== null) {
    responseHeaders['Content-Range'] = contentRange;
  }

  // 4. 流式转发上游响应体，透传状态码（200 或 206）
  // 异步记录下载统计（不阻塞响应）
  // 同时维护 per-software 与 global 计数，确保实际下载流量驱动统计，
  // 而非依赖前端按钮点击（前端已移除显式 POST，避免重复计数）。
  c.executionCtx.waitUntil(
    (async () => {
      const now = new Date().toISOString();
      const statsKey = `stats:software:${softwareId}`;
      const GLOBAL_KEY = 'stats:global';
      const STATS_TTL = 86400 * 30;

      // per-software：若该软件此前无记录则视为新增
      const existing = await c.env.CATALOG_CACHE.get<{ downloads?: number }>(statsKey, 'json');
      const isNew = !existing || (existing.downloads ?? 0) === 0;
      await c.env.CATALOG_CACHE.put(
        statsKey,
        JSON.stringify({
          downloads: (existing?.downloads ?? 0) + 1,
          lastDownloaded: now,
        }),
        { expirationTtl: STATS_TTL },
      );

      // global：totalDownloads +1，uniqueSoftware 仅在首次下载该软件时 +1
      const global =
        (await c.env.CATALOG_CACHE.get<{
          totalDownloads?: number;
          uniqueSoftware?: number;
          lastUpdated?: string;
        }>(GLOBAL_KEY, 'json')) ?? {
          totalDownloads: 0,
          uniqueSoftware: 0,
          lastUpdated: now,
        };
      await c.env.CATALOG_CACHE.put(
        GLOBAL_KEY,
        JSON.stringify({
          totalDownloads: (global.totalDownloads ?? 0) + 1,
          uniqueSoftware: (global.uniqueSoftware ?? 0) + (isNew ? 1 : 0),
          lastUpdated: now,
        }),
        { expirationTtl: STATS_TTL },
      );
    })().catch(() => {}),
  );

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    headers: responseHeaders,
  });
});

export default download;
