import { Hono } from 'hono';
import type { Env, SoftwareEntry, Architecture } from '../types';
import type { UrlPlatform, UrlArchitecture } from '../../../shared/constants';
import {
  HUAWEI_RULES,
  NJU_RULES,
  TUNA_RULES,
  ALIYUN_RULES,
  TENCENT_RULES,
  NPMMIRROR_RULES,
  BFSU_RULES,
  SJTU_RULES,
  USTC_RULES,
  GHPROXY_RULES,
  GHPROXY_NET_RULES,
  CN_REDIRECT_HOSTS,
  applyRules,
  hostFromUrl,
  resolveArchitectureUrl,
  resolveVersionedPlatformUrl,
  resolveVersionedArchitectureUrl,
  resolvePlatformUrl,
} from '../../../shared/constants';
import catalogData from '../data/catalog.json';
import { getSyncedSoftware } from '../sync';
import { isTechPowerUpFileHost, resolveTechPowerUpGpuZ } from '../downloadResolvers';
import { recordDownload } from '../statsStore';
import { resolveHistoricalVersionUrl } from '../versionAssets';

/**
 * 代理下载路由
 *
 * 挂载于 `/download`：
 * - GET /:softwareId   流式代理下载（多源回退）
 *
 * 实现：
 * - 国内客户端提速：当 `cf.country === 'CN'` 且候选源含可重定向镜像站（华为云 / 腾讯云）时，探测后
 *   302 重定向到该镜像站，绕开 Worker 中转；未命中则回退流式代理
 * - 并行竞争：官方源 → 华为云 / 南京大学 / 清华 TUNA / 阿里云 / 腾讯云镜像，首个返回 2xx/206 的源胜出，其余立即取消
 * - 设置 Content-Disposition: attachment、Cache-Control: public, max-age=1800、正确的 Content-Type
 * - 透传 Range 请求头支持断点续传（透传上游 206 Partial Content 状态码）
 * - 所有源均失败返回 502，单源响应头超时（8s）触发取消
 */
const download = new Hono<{ Bindings: Env }>();

const catalog = catalogData as SoftwareEntry[];

/**
 * 镜像站与重定向目标域名（非 catalog 直出）。
 *
 * 路径规则会生成镜像站 URL，GitHub Releases 下载会 302 到
 * *.githubusercontent.com，这些域名不在 catalog 里，需在此显式声明。
 */
const EXTRA_ALLOWED_HOSTS: string[] = [
  // 镜像站
  'mirrors.huaweicloud.com',
  'mirror.nju.edu.cn',
  'mirrors.tuna.tsinghua.edu.cn',
  'mirrors.ustc.edu.cn',
  'mirrors.aliyun.com',
  'mirrors.cloud.tencent.com',
  'cdn.npmmirror.com',
  'mirrors.bfsu.edu.cn',
  'mirror.sjtu.edu.cn',
  // GitHub / CDN 重定向目标
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'codeload.github.com',
  'desktop.githubusercontent.com',
  'raw.githubusercontent.com',
  'cdn.jsdelivr.net',
  'storage.googleapis.com',
  'ftp.osuosl.org',
  'mirrors.edge.kernel.org',
  'registry.npmjs.org',
  'npmjs.com',
  // GitHub Release 资产加速节点（开发者向源）
  'gh-proxy.com',
  'ghproxy.net',
];

/** 从 URL 模板中提取 host（占位符只出现在路径/查询中，不影响 authority 段） */
function hostOf(url: string): string | null {
  const m = /^https?:\/\/([^/?#]+)/i.exec(url);
  return m ? m[1].toLowerCase() : null;
}

/**
 * 下载代理目标域名白名单。
 *
 * 由「静态 catalog 中所有下载 URL 的域名」+「镜像站/CDN 域名」自动构建，
 * 避免 catalog 新增软件时白名单漂移导致对应软件恒定 403。
 * 仅基于打包的静态 catalog 推导（不信任 KV/上游注入的 URL），
 * 因此仍可防止 Worker 被用作开放代理。
 */
const ALLOWED_DOWNLOAD_HOSTS = new Set<string>(EXTRA_ALLOWED_HOSTS);
for (const entry of catalog) {
  const architectureUrls = Object.values(entry.architectureUrls ?? {})
    .flatMap((assets) => Object.values(assets ?? {}));
  for (const url of [entry.originalUrl, ...Object.values(entry.platformUrls ?? {}), ...architectureUrls]) {
    if (!url) continue;
    const host = hostOf(url);
    if (host) ALLOWED_DOWNLOAD_HOSTS.add(host);
  }
}

/**
 * 校验 URL 的 host 是否在白名单内。
 * 抛出 Error 表示不允许的域名，调用方应返回 403。
 */
function assertAllowedHost(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('invalid_url');
  }
  // 静态目录中的全部下载源已是 HTTPS。拒绝明文协议、URL 凭据，避免白名单主机
  // 被用作 `https://allowed.example@evil.example/` 等混淆载体。
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) {
    throw new Error('unsafe_url');
  }
  const host = parsed.hostname;
  // 一次性签名直链（TechPowerUp）的服务器编号不固定（us1-dl ~ us9-dl），
  // 无法在构建期枚举，按主机名模式放行；协议/凭据/端口校验仍在上方统一生效。
  if (!ALLOWED_DOWNLOAD_HOSTS.has(host) && !isTechPowerUpFileHost(host)) {
    throw new Error(`host_not_allowed:${host}`);
  }
}

/** 最多跟随 4 次受校验的重定向，避免循环和不受控的出站请求链。 */
const MAX_UPSTREAM_REDIRECTS = 4;

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

/**
 * 对每一跳都执行 HTTPS 与主机白名单校验的下载请求。
 *
 * fetch 默认会自动跟随重定向；若只检查首跳，受信任源被错误配置或被劫持后可以把
 * Worker 引向未授权主机。这里用 manual 模式读取 Location，再校验后继续请求。
 */
export async function fetchAllowedDownloadUrl(url: string, init: RequestInit): Promise<Response> {
  let currentUrl = url;
  for (let redirects = 0; redirects <= MAX_UPSTREAM_REDIRECTS; redirects++) {
    assertAllowedHost(currentUrl);
    const response = await fetch(currentUrl, { ...init, redirect: 'manual' });
    if (!isRedirectStatus(response.status)) return response;

    const location = response.headers.get('Location');
    try {
      await response.body?.cancel();
    } catch {
      /* 释放重定向响应体失败不应掩盖后续安全校验 */
    }
    if (!location) throw new Error('redirect_missing_location');

    let nextUrl: string;
    try {
      nextUrl = new URL(location, currentUrl).toString();
    } catch {
      throw new Error('redirect_invalid_location');
    }
    assertAllowedHost(nextUrl);
    currentUrl = nextUrl;
  }
  throw new Error('redirect_limit_exceeded');
}

/**
 * 构建候选下载源列表（并行竞争，多源提升可用性）：
 * 1. 官方下载 URL
 * 2. 华为云镜像（对 CDN 友好，但新版本有 1-3 天同步延迟）
 * 3. 南京大学镜像 / 清华 TUNA 镜像（复刻上游目录结构，同步最快）
 * 4. 阿里云镜像（商业 CDN，按平台分目录；Cloudflare 出口可达）
 * 5. 腾讯云镜像（商业 CDN，Cloudflare 出口可达且可服务端探测，可作重定向目标）
 *
 * 全部并发请求、首个返回 2xx/206 者胜出，因此单个源 404（镜像站尚未同步
 * 最新版本）或被上游拒绝都不影响整体可用性，只要有一个源可用即可。
 * 例：Python 3.14.8 尚未同步到华为云、NJU/TUNA 对 CF 出口不可达时，
 * 阿里云 / USTC / BFSU / SJTU / npmmirror 可作为兜底，避免 502 空窗。
 */
export function getCandidateUrls(originalUrl: string, platform: UrlPlatform): string[] {
  const urls = [originalUrl];
  const seen = new Set([originalUrl]);
  const ruleSets = [
    HUAWEI_RULES,
    TENCENT_RULES,
    NPMMIRROR_RULES,
    BFSU_RULES,
    SJTU_RULES,
    NJU_RULES,
    TUNA_RULES,
    ALIYUN_RULES,
    USTC_RULES,
    GHPROXY_RULES,
    GHPROXY_NET_RULES,
  ];
  for (const rules of ruleSets) {
    const mirror = applyRules(originalUrl, rules, platform);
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
export function extractFilename(url: string): string {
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
export function sanitizeFilename(name: string): string {
  const cleaned = name
    // 先移除双向控制符与零宽字符：否则可构造 `exe\u202Efdp.exe` 这类文件名，
    // 在资源管理器中显示为 `exe.pdf`（扩展名伪装），诱导用户执行错误文件。
    .replace(/[\u202A-\u202E\u2066-\u2069\u200B-\u200F\uFEFF]/g, '')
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
 * 根据平台参数选择下载 URL
 *
 * 优先级：
 *   1. platformUrls[platform]（同步器填充的多平台 URL）
 *   2. originalUrl（向后兼容，默认 Windows）
 */
export function resolveDownloadUrl(
  software: SoftwareEntry,
  platform: UrlPlatform,
  architecture?: UrlArchitecture | null,
): string | null {
  if (architecture) return resolveArchitectureUrl(software, platform, architecture);
  return resolvePlatformUrl(software, platform);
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

/** 伪装常见浏览器 User-Agent，避免部分源拦截无 UA / Cloudflare Workers 请求 */
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/** 候选源可用性探测的超时时间（毫秒）。Workers 出口到镜像站的响应头通常 <1.5s，留出余量。 */
const PROBE_HEADER_TIMEOUT_MS = 3000;

/**
 * 历史版本号允许的字符集：字母/数字开头，其后仅允许字母数字与 `._+-`。
 *
 * `?version=` 会被拼进镜像站 URL（resolveVersionedPlatformUrl），若不限制字符集，
 * 形如 `1.0/../../x` 或带 `?`/`#` 的值可穿越路径或注入查询串，访问白名单主机上的
 * 任意路径。此处显式拒绝非法版本号，避免路径穿越与参数注入。
 */
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/;

/** 仅接受单区间 bytes Range；多区间与倒置区间直接 400，避免上游 416 被误判为源故障。 */
function isValidSingleRange(value: string): boolean {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return false;
  if (!match[1]) return Number(match[2]) > 0;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && end >= start;
}

/**
 * 探测结果内存缓存（按 Worker isolate 生效）。
 *
 * 同一 isolate 内对同一 URL 只探测一次，显著降低「每次下载都探测镜像站」带来的
 * 压力与被限流风险（华为云对突发探测可能变慢/拒绝，导致重定向时有时无）。
 * TTL 内复用结果，过期后重新探测以感知镜像站新同步的版本。
 */
const PROBE_CACHE_TTL_MS = 10 * 60 * 1000;
const probeCache = new Map<string, { ok: boolean; exp: number }>();
const probeInflight = new Map<string, Promise<boolean>>();

/**
 * 探测单个候选源是否可用（带 isolate 内存缓存）。
 *
 * 仅发起 `Range: bytes=0-0` 的轻量请求获取响应头（不传输文件内容），
 * 命中 2xx/206 即视为可用，随即取消响应体。用于决定 302 重定向目标，
 * 避免把客户端重定向到尚未同步该版本、返回 404 的镜像站。
 */
export async function probeSource(url: string): Promise<boolean> {
  const now = Date.now();
  const cached = probeCache.get(url);
  if (cached && cached.exp > now) return cached.ok;
  const pending = probeInflight.get(url);
  if (pending) return pending;

  const request = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_HEADER_TIMEOUT_MS);
    let ok = false;
    try {
      const res = await fetchAllowedDownloadUrl(url, {
        method: 'GET',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/octet-stream,*/*;q=0.8',
          Range: 'bytes=0-0',
        },
        signal: controller.signal,
      });
      const statusOk = res.ok || res.status === 206;
      const contentType = (res.headers.get('Content-Type') ?? '').toLowerCase();
      ok = statusOk && !contentType.includes('text/html');
      await res.body?.cancel();
    } catch {
      ok = false;
    } finally {
      clearTimeout(timer);
    }
    if (probeCache.size > 500) probeCache.clear();
    probeCache.set(url, { ok, exp: Date.now() + PROBE_CACHE_TTL_MS });
    return ok;
  })();

  probeInflight.set(url, request);
  try {
    return await request;
  } finally {
    if (probeInflight.get(url) === request) probeInflight.delete(url);
  }
}

/**
 * 重定向探测等待预算。
 *
 * 探测并发进行，但最多等待这么久；超时后不再阻塞客户端，立即进入代理竞争
 * （探测仍在后台继续，结果写入 isolate 缓存供后续请求直接命中）。
 * 这样即使所有镜像站都不可达，用户也不会先白等 3s 再开始下载。
 */
const REDIRECT_PROBE_BUDGET_MS = 1200;

/** 在预算内取首个可用源；超时返回 null，不取消后台探测 */
async function firstAvailableSourceWithin(urls: string[], budgetMs: number): Promise<string | null> {
  if (urls.length === 0) return null;
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, budgetMs);
    firstAvailableSource(urls).then((target) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(target);
    });
  });
}

/**
 * 并行探测候选镜像，返回首个可用源。
 *
 * 之前的实现用 Promise.all 等全部探测完成，会被最慢的源拖住
 * （单源超时 3s，实测国内用户每次下载前要白等 3~4s）。
 * 这里任一源探测成功即立刻返回，不等待其余探测；全部失败才返回 null。
 */
async function firstAvailableSource(urls: string[]): Promise<string | null> {
  if (urls.length === 0) return null;
  return new Promise((resolve) => {
    let remaining = urls.length;
    let settled = false;
    for (const url of urls) {
      probeSource(url)
        .then((ok) => {
          remaining--;
          if (settled) return;
          if (ok) {
            settled = true;
            resolve(url);
          } else if (remaining === 0) {
            settled = true;
            resolve(null);
          }
        })
        .catch(() => {
          remaining--;
          if (!settled && remaining === 0) {
            settled = true;
            resolve(null);
          }
        });
    }
  });
}

/**
 * 失效上报的服务端复核：探测该软件在当前平台的全部候选源。
 *
 * 只要有一个源返回 2xx/206 即认为「源仍可访问」，用于区分镜像真的挂了
 * 与用户本地网络/浏览器问题，避免少量误报把可用软件压成「暂不可用」。
 */
export async function verifySourceReachability(
  software: SoftwareEntry,
  platform: UrlPlatform,
): Promise<'reachable' | 'unreachable' | 'unknown'> {
  const originalUrl = resolvePlatformUrl(software, platform);
  if (!originalUrl) return 'unknown';
  const urls = getCandidateUrls(originalUrl, platform).slice(0, 6);
  const results = await Promise.all(
    urls.map((url) => probeSource(url).catch(() => false)),
  );
  return results.some(Boolean) ? 'reachable' : 'unreachable';
}

/**
 * Workers 出口不可靠、仅作兜底的镜像主机（见 shared/constants.ts 中 CN_REDIRECT_HOSTS 的说明）。
 *
 * 南大 / 清华 TUNA 对国内客户端极快，但从 Cloudflare Workers 出口常不可达/被拒，
 * 在并行竞争里往往注定失败。对它们采用「对冲」策略：延后 HEDGE_DELAY_MS 才启动，
 * 若官方或可达镜像已在延迟窗口内响应，就不再发起这些注定失败的请求；
 * 若可达源全部缓慢/失败，它们仍会兜底参与竞争，不牺牲可用性。
 */
const DEFERRED_MIRROR_HOSTS = ['mirror.nju.edu.cn', 'mirrors.tuna.tsinghua.edu.cn'];
/** 对冲延迟：给官方 / 可达源一个先发窗口（毫秒） */
const HEDGE_DELAY_MS = 400;

/** 轻量 sleep，用于对冲延迟 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 并行竞争所有候选源，首个返回 2xx/206（且非 HTML）的源胜出，其余立即取消。
 *
 * 相比顺序回退，并行竞争将最坏情况下的回退延迟从 N × timeout 压缩为 1 × timeout，
 * 对首源不可达/被墙的场景有显著提速。使用 Promise.any 实现：
 *   - 任一源 fulfilled → 返回该响应，其余源通过 AbortController 取消
 *   - 全部 rejected → 返回 null，所有失败原因已收集到 out
 *
 * 对冲：Workers 出口不可靠的镜像（南大/TUNA）延后启动，避免白白发起注定失败的请求；
 * 官方与可达镜像仍立即竞争，故不影响正常路径的延迟。
 *
 * 注意：超时仅作用于响应头阶段。一旦响应头到达，超时定时器被清除，
 * 后续流式传输不再受超时控制（大文件下载需要充足时间）。
 */
async function raceSources(
  urls: string[],
  range: string | null,
  ifRange: string | null,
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
      // 对冲：Workers 出口不可靠的镜像延后启动；窗口内若已有源胜出则不再发起
      if (DEFERRED_MIRROR_HOSTS.includes(hostFromUrl(url))) {
        await sleep(HEDGE_DELAY_MS);
        if (winnerIndex !== -1) throw new Error('hedged_skip');
      }
      const headers: Record<string, string> = {
        'User-Agent': BROWSER_UA,
        Accept: 'application/octet-stream,*/*;q=0.8',
      };
      if (range) headers['Range'] = range;
      if (ifRange) headers['If-Range'] = ifRange;
      const res = await fetchAllowedDownloadUrl(url, {
        method: 'GET',
        headers,
        signal: controllers[i].signal,
      });
      // 部分镜像站对不存在的路径返回状态 200 的 HTML 门户/错误页（而非 404）。
      // 若不过滤，这类响应会与真实安装包一同竞争，可能「胜出」并把 HTML 当二进制下发。
      // 故与 probeSource 判定保持一致：仅 2xx/206 且非 text/html 才视为成功。
      const contentType = (res.headers.get('Content-Type') ?? '').toLowerCase();
      const isHtml = contentType.includes('text/html');
      const isRangeNotSatisfiable = res.status === 416;
      if (((res.ok || res.status === 206) && !isHtml) || isRangeNotSatisfiable) {
        out.push({ url, ok: true, status: res.status });
        return res;
      }
      // 非 2xx 或 HTML 响应：释放响应体并视为失败。
      // cancel() 返回 Promise，不 await 会产生未处理的 rejection，故这里吞掉释放异常。
      try {
        await res.body?.cancel();
      } catch {
        /* 释放响应体失败可忽略 */
      }
      out.push({ url, ok: false, status: res.status, error: isHtml ? 'html_response' : undefined });
      throw new Error(isHtml ? 'HTML response' : `HTTP ${res.status}`);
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
 * 查询参数：
 * - platform: windows | macos | linux（缺省回退 windows）
 * - version:  可选，指定历史版本；catalog 的 platformUrls 为模板，可按版本重建官方 URL。
 *             模板不含版本占位符的软件返回 400 version_unsupported。
 *
 * 多源并行竞争流式代理下载流程：
 * 1. 查找 catalog，找不到返回 404
 * 2. 校验下载 URL host 在白名单内（防 SSRF / 开放代理）
 * 3. 国内客户端（cf.country === 'CN'）且候选源含可重定向镜像站时，探测后 302 重定向到
 *    该镜像站；未命中则继续走流式代理
 * 4. 并行请求所有候选源（官方 → 华为云 / 南大 / TUNA / 阿里云 / 腾讯云），首个返回 2xx/206 的源胜出，
 *    其余立即取消。相比顺序回退，最坏情况延迟从 N × timeout 降至 1 × timeout。
 * 5. 设置正确的 Content-Disposition / Cache-Control / Content-Type
 * 6. 透传 Range 请求头支持断点续传
 * 7. 所有源均失败返回 502（响应体不泄露内部 URL，仅记录到日志）
 */
download.get('/:softwareId', async (c) => {
  const softwareId = c.req.param('softwareId');
  const range = c.req.header('range') ?? null;
  const ifRange = c.req.header('if-range') ?? null;
  if (range && !isValidSingleRange(range)) {
    return c.json({ error: 'invalid_range', message: 'Range 请求格式非法' }, 400);
  }
  const platform = c.req.query('platform') ?? null;
  // 可选：指定历史版本下载（catalog 的 platformUrls 为模板，可按版本重建官方 URL）
  const requestedVersion = c.req.query('version') ?? null;
  const architectureParam = c.req.query('arch') ?? null;

  // 版本号字符集校验：拒绝含 `/`、`?`、`#`、`..` 等可穿越路径或注入参数的值
  if (requestedVersion && !VERSION_PATTERN.test(requestedVersion)) {
    return c.json({ error: 'invalid_version', message: '版本号格式非法' }, 400);
  }
  const validArchitectures: Architecture[] = ['x64', 'arm64', 'x86', 'universal'];
  if (architectureParam && !validArchitectures.includes(architectureParam as Architecture)) {
    return c.json({ error: 'invalid_architecture', message: 'CPU 架构参数非法' }, 400);
  }

  // 速率限制：每 IP 每分钟最多 60 次下载请求，防止滥用。
  // 使用 Cloudflare 原生 RateLimit binding：
  //   - 原子计数，修复 KV get+put 非原子导致的并发绕过
  //   - 零 KV 读写消耗（KV 免费版每日仅 1000 次写入，此前每次下载消耗 1 次）
  // binding 未配置（如本地 wrangler dev 未声明）时跳过限流；生产绑定故障则安全返回 503。
  if (c.env.DOWNLOAD_RATE_LIMIT) {
    const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
    try {
      const result = await c.env.DOWNLOAD_RATE_LIMIT.limit({ key: `dl:${ip}` });
      if (!result.success) {
        return c.json({ error: 'rate_limited', message: 'Too many download requests' }, 429);
      }
    } catch {
      // 限流服务故障时不要把下载代理退化成无保护的公共中转。
      // 本地 wrangler dev 未配置 binding 时不会进入此分支；生产环境返回 503，
      // 让调用方稍后重试，同时避免攻击者趁限流故障消耗 Worker 出口和上游带宽。
      c.header('Retry-After', '30');
      return c.json({ error: 'rate_limit_unavailable', message: 'Download protection is temporarily unavailable' }, 503);
    }
  }

  // 1. 查找 catalog（优先同步后的目录，含多平台 URL）
  const software = await getSyncedSoftware(c.env, catalog as SoftwareEntry[], softwareId);
  if (!software) {
    return c.json({ error: 'not_found', message: 'Software not found' }, 404);
  }

  // 在线工具：没有安装包，/download 不是有效入口，直接引导用户到官方网站使用。
  if (software.webTool) {
    return c.json(
      {
        error: 'web_tool',
        message: '该条目是在线工具，没有安装包，请直接访问官方网站使用。',
        homepage: software.homepage,
      },
      410,
    );
  }

  // 静态标记为不可用（目录 `unavailable: true`）：上游已不再提供可直连的安装包，
  // 直接返回 410 并引导到官网，避免每次下载都发起多源竞争后返回 502。
  // 注意：由用户失效上报推导的 unavailable 只在目录接口注入，不会出现在这里。
  if (software.unavailable) {
    return c.json(
      {
        error: 'unavailable',
        message: '该软件暂不可用：上游未提供可直连的安装包，请前往官方网站下载。',
        homepage: software.homepage,
      },
      410,
    );
  }

  // 2. 根据平台参数解析下载 URL；带 ?version= 时按指定历史版本重建
  //    规范化平台：downloadUrl 与候选源生成须按同一平台处理，
  //    否则按平台分目录的镜像规则（如阿里云 python-release/windows）会不一致。
  const normalizedPlatform: UrlPlatform =
    platform === 'macos' || platform === 'linux' ? platform : 'windows';
  const requestedArchitecture = architectureParam as UrlArchitecture | null;
  const architectureAssets = software.architectureUrls?.[normalizedPlatform];
  if (
    requestedArchitecture
    && !architectureAssets?.[requestedArchitecture]
    && !architectureAssets?.universal
  ) {
    return c.json(
      { error: 'architecture_unsupported', message: '该软件没有对应的 CPU 架构安装包' },
      400,
    );
  }

  let downloadUrl: string;
  if (requestedVersion && requestedVersion !== software.version) {
    const rebuilt = requestedArchitecture
      ? resolveVersionedArchitectureUrl(software, normalizedPlatform, requestedArchitecture, requestedVersion)
      : resolveVersionedPlatformUrl(software, normalizedPlatform, requestedVersion);
    if (!rebuilt) {
      // 模板不含版本占位符（如 OpenJDK 的 GitHub 资产直链），无法按版本重建，
      // 明确拒绝而非回退到当前版本，避免用户误下到错误版本
      return c.json(
        { error: 'version_unsupported', message: `该软件不支持按版本下载: ${requestedVersion}` },
        400,
      );
    }
    // 上游版本接口已缓存该版本的真实资产直链时以它为准，
    // 修正资产名与 tag 不成机械对应（如 Temurin 17.0.9+9.1）导致的重建 404
    downloadUrl =
      (await resolveHistoricalVersionUrl(
        c.env,
        software,
        normalizedPlatform,
        requestedVersion,
        rebuilt,
      )) ?? rebuilt;
  } else {
    const resolved = resolveDownloadUrl(software, normalizedPlatform, requestedArchitecture);
    if (!resolved) {
      return c.json(
        { error: 'architecture_unsupported', message: '该软件没有对应的 CPU 架构安装包' },
        400,
      );
    }
    downloadUrl = resolved;
  }

  // 2.5 一次性签名直链：上游不提供稳定地址，现场换取（如 TechPowerUp GPU-Z）。
  //     失败时明确报错并给出官网，绝不把下载页 HTML 当作安装包下发。
  if (software.downloadResolver === 'techpowerup-gpuz') {
    const targetVersion = requestedVersion ?? software.version;
    const resolvedUrl = await resolveTechPowerUpGpuZ(targetVersion);
    if (!resolvedUrl) {
      console.error(`[download] resolver failed: techpowerup-gpuz (software=${softwareId}, version=${targetVersion})`);
      return c.json(
        {
          error: 'resolver_failed',
          message: '上游未返回可用安装包，请稍后重试或前往官方网站下载。',
          homepage: software.homepage,
        },
        502,
      );
    }
    downloadUrl = resolvedUrl;
  }

  // 3. 域名白名单校验：防止 Worker 被用作开放代理访问任意 URL
  try {
    assertAllowedHost(downloadUrl);
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown';
    console.warn(`[download] host rejected: ${msg} (software=${softwareId})`);
    return c.json({ error: 'forbidden_host', message: 'Download host not allowed' }, 403);
  }

  const candidateUrls = getCandidateUrls(downloadUrl, normalizedPlatform);
  // 所有候选源都必须通过白名单（镜像站 URL 也应已在白名单内）
  for (const u of candidateUrls) {
    try {
      assertAllowedHost(u);
    } catch {
      console.warn(`[download] candidate host rejected: ${u}`);
      return c.json({ error: 'forbidden_host', message: 'Download host not allowed' }, 403);
    }
  }

  // 4. 国内客户端提速：优先 302 重定向到国内快速镜像站，绕开 Worker 中转。
  //    实测国内镜像直连可达 7+ MB/s，而经 Worker 中转仅 ~3 MB/s。
  //    仅探测「Workers 出口可达」的重定向候选源（见 CN_REDIRECT_HOSTS），
  //    最多等待 REDIRECT_PROBE_BUDGET_MS；未命中（如该软件无镜像规则，或镜像站
  //    尚未同步该版本）则回退流式代理。本地测试 / wrangler dev 无 cf 信息 → 直接走代理，
  //    不影响单测与本地验证。
  const cf = (c.req.raw as unknown as { cf?: { country?: string } }).cf;
  if (cf?.country === 'CN') {
    const redirectCandidates = candidateUrls.filter((u) =>
      CN_REDIRECT_HOSTS.includes(hostFromUrl(u)),
    );
    if (redirectCandidates.length > 0) {
      const target = await firstAvailableSourceWithin(redirectCandidates.slice(0, 4), REDIRECT_PROBE_BUDGET_MS);
      if (target) {
        // 重定向同样计入下载统计（客户端最终从镜像站取文件）；用规范 id 记录，避免 slug/旧链接造成统计分裂
        c.executionCtx.waitUntil(recordDownload(c.env, software.id).catch((error) => {
          console.error('[stats] redirected download counter write failed:', error instanceof Error ? error.message : String(error));
        }));
        // 允许客户端（浏览器/下载器）私有缓存这条 302 五分钟：
        // 多线程下载器可复用跳转，但共享边缘缓存不能按 cf.country 分键，
        // 使用 public 会把国内镜像重定向串给非 CN 用户。
        c.header('Cache-Control', 'private, max-age=300');
        return c.redirect(target, 302);
      }
    }
  }

  const rawFilename = extractFilename(downloadUrl);
  const filename = sanitizeFilename(rawFilename);

  // 5. 分波竞争：首波只放官方 + 前 4 个镜像，失败后再补赛，限制单次出站并发。
  const attempts: FetchAttempt[] = [];
  const firstWave = candidateUrls.slice(0, 5);
  let upstreamRes = await raceSources(firstWave, range, ifRange, attempts);
  for (let offset = firstWave.length; !upstreamRes && offset < candidateUrls.length; offset += 4) {
    upstreamRes = await raceSources(candidateUrls.slice(offset, offset + 4), range, ifRange, attempts);
  }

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

  // 6. 构建响应头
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
    // 安装包本身不可变：URL 里带当前版本号（如 python-3.14.8-amd64.exe）时
    // 直接给 24 小时 immutable，热门版本一天内的重复下载几乎全部由边缘缓存返回，
    // 不执行 Worker、不计入每日请求额度；滚动下载地址（/latest、/stable）内容会变，
    // 仍保持 30 分钟缓存。
    // 代价：缓存命中不执行 Worker，该次下载不计入统计（首次与回源后的下载仍会计）。
    // 国内 302 重定向分支仅允许客户端私有缓存，避免地区相关响应进入共享边缘缓存。
    'Cache-Control': software.version && downloadUrl.includes(software.version)
      ? 'public, max-age=86400, immutable'
      : 'public, max-age=1800, stale-while-revalidate=600',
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
  if (upstreamRes.status === 206 || /bytes/i.test(upstreamRes.headers.get('Accept-Ranges') ?? '')) {
    responseHeaders['Accept-Ranges'] = 'bytes';
  }

  // 7. 流式转发上游响应体，透传状态码（200 或 206）
  // 异步记录下载统计（不阻塞响应）：迁移完成后由 SQLite Durable Object 原子递增；
  // legacy 阶段通过 DO 写租约串行保护旧 KV 聚合，写失败只记录日志，不中断文件流。
  // 统计由实际代理流量驱动，而非前端按钮点击（前端已移除显式 POST，避免重复计数）。
  c.executionCtx.waitUntil(
    recordDownload(c.env, software.id).catch((error) => {
      console.error('[stats] download counter write failed:', error instanceof Error ? error.message : String(error));
    }),
  );

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    headers: responseHeaders,
  });
});

export default download;
