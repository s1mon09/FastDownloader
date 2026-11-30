/**
 * 下载源健康检测
 *
 * 挂载于 `/api/sources`：
 *   GET /api/sources/:softwareId?platform=windows|macos|linux&arch=x64
 *
 * 前端弹窗里的测速只能测「用户到镜像」的握手延迟，拿不到 HTTP 状态码
 * （no-cors 是不透明响应），因此镜像站尚未同步新版本时看到的仍是「快」，
 * 点下去才 404。这里由服务端用与真实下载相同的候选源规则并发探测，
 * 返回各源的可达状态与响应用时，结果缓存 10 分钟避免重复探测。
 *
 * 注意：服务端探测来自 Cloudflare 出口，与用户本机网络存在差异，
 * 前端展示时需明确标注「仅供参考」。
 */
import { Hono } from 'hono';
import type { Env, SoftwareEntry } from '../types';
import type { UrlPlatform, UrlArchitecture, PathRule } from '../../../shared/constants';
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
  applyRules,
  softwareSlug,
  resolveVersionedPlatformUrl,
  resolveVersionedArchitectureUrl,
} from '../../../shared/constants';
import catalogData from '../data/catalog.json';
import { getSyncedCatalog } from '../sync';
import { resolveHistoricalVersionUrl } from '../versionAssets';
import { fetchAllowedDownloadUrl, resolveDownloadUrl } from './download';
import { cachedJsonGet, cachedJsonPut } from '../edgeCache';

const sources = new Hono<{ Bindings: Env }>();

const catalog = catalogData as SoftwareEntry[];

/** 结果缓存时间（秒）：同一软件/平台/架构在 10 分钟内复用探测结果 */
const CACHE_TTL_SECONDS = 600;
/**
 * 探测结果缓存策略：Cache API 存 10 分钟（不消耗 KV 写入配额）。
 * 探测本身要对多个外部源发子请求，成本高；结果 10 分钟内本来就不变，
 * 直接让 Workers Cache 在边缘返回（命中时不执行 Worker），省掉重复探测。
 */
const SOURCE_HEALTH_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=600';
/** 单源探测超时（毫秒） */
const PROBE_TIMEOUT_MS = 4500;
/** 缓存键前缀（结构变更时提升版本，避免旧缓存缺少新增字段） */
const CACHE_PREFIX = 'source-health:v4:';
/** 每次请求最多探测 6 个已配置源，避免公开接口放大为大规模并发扫描。 */
const MAX_CANDIDATES = 6;
/** 候选源探测的最大并发数。 */
const PROBE_CONCURRENCY = 3;
const VALID_ARCHITECTURES: UrlArchitecture[] = ['x64', 'arm64', 'x86', 'universal'];
const VERSION_PATTERN = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,63}$/;

/** 候选镜像与前端弹窗使用的源 id 保持一致，便于对照展示 */
const MIRROR_RULES: Array<{ id: string; name: string; rules: PathRule[] }> = [
  { id: 'huawei', name: '华为云', rules: HUAWEI_RULES },
  { id: 'nju', name: '南京大学', rules: NJU_RULES },
  { id: 'tuna', name: '清华 TUNA', rules: TUNA_RULES },
  { id: 'aliyun', name: '阿里云', rules: ALIYUN_RULES },
  { id: 'tencent', name: '腾讯云', rules: TENCENT_RULES },
  { id: 'npmmirror', name: 'npmmirror', rules: NPMMIRROR_RULES },
  { id: 'bfsu', name: '北外镜像', rules: BFSU_RULES },
  { id: 'sjtu', name: '上交镜像', rules: SJTU_RULES },
  { id: 'ustc', name: '中科大镜像', rules: USTC_RULES },
  // 开发者向：GitHub Release 资产加速节点，仅对 GitHub 托管的安装包生效
  { id: 'ghproxy', name: 'GitHub 加速', rules: GHPROXY_RULES },
  { id: 'ghproxynet', name: 'GitHub 加速 2', rules: GHPROXY_NET_RULES },
];

function findSoftware(list: SoftwareEntry[], id: string): SoftwareEntry | undefined {
  return list.find((s) => s.id === id) ?? list.find((s) => softwareSlug(s.id) === id);
}

interface ProbeResult {
  ok: boolean;
  status: number;
  latency: number;
  /** 是否支持 Range 断点续传（Accept-Ranges: bytes 或 206 响应） */
  acceptRanges: boolean;
  /** 文件总字节数（来自 Content-Length 或 Content-Range），未知时为 null */
  size: number | null;
}

/**
 * 探测单个 URL。
 *
 * 优先 HEAD（不消耗流量）；镜像站拒绝 HEAD 时用 `Range: bytes=0-0` 复核。
 * 只等待响应头，拿到后立即取消响应体，避免误拉整个安装包。
 */
async function probeSource(url: string): Promise<ProbeResult> {
  const start = Date.now();
  const request = async (method: 'HEAD' | 'GET') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    try {
      return await fetchAllowedDownloadUrl(url, {
        method,
        signal: controller.signal,
        headers: {
          'User-Agent': 'MirrorStation-Health/1.0',
          ...(method === 'GET' ? { Range: 'bytes=0-0' } : {}),
        },
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let resp = await request('HEAD');
    const headContentType = (resp.headers.get('content-type') ?? '').toLowerCase();
    const shouldRetry = [403, 405, 501].includes(resp.status)
      || (resp.ok && headContentType.includes('text/html'));
    await resp.body?.cancel().catch(() => {});
    if (shouldRetry) resp = await request('GET');

    const finalContentType = (resp.headers.get('content-type') ?? '').toLowerCase();
    const acceptRanges =
      /bytes/i.test(resp.headers.get('accept-ranges') ?? '') || resp.status === 206;
    let size: number | null = null;
    const contentRange = resp.headers.get('content-range');
    if (contentRange) {
      const match = /\/(\d+)\s*$/.exec(contentRange);
      if (match) size = Number(match[1]);
    }
    if (size === null) {
      const length = Number(resp.headers.get('content-length'));
      if (Number.isFinite(length) && length > 0) size = length;
    }
    await resp.body?.cancel().catch(() => {});
    return {
      ok: resp.ok && !finalContentType.includes('text/html'),
      status: resp.status,
      latency: Date.now() - start,
      acceptRanges,
      size,
    };
  } catch {
    return { ok: false, status: 0, latency: Date.now() - start, acceptRanges: false, size: null };
  }
}

/** 有上限的并发映射，避免一次请求同时占满 Worker 的出站子请求配额。 */
async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await mapper(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

sources.get('/:softwareId', async (c) => {
  // 该接口会对多个外部镜像发起探测，必须具有独立、失败关闭的限流保护。
  const rateLimit = c.env.SOURCE_HEALTH_RATE_LIMIT;
  if (!rateLimit) {
    c.header('Retry-After', '30');
    return c.json({ error: 'rate_limit_unavailable', message: 'Source health protection is temporarily unavailable' }, 503);
  }
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
  try {
    const result = await rateLimit.limit({ key: `sources:${ip}` });
    if (!result.success) {
      c.header('Retry-After', '60');
      return c.json({ error: 'rate_limited', message: 'Too many source health checks' }, 429);
    }
  } catch {
    c.header('Retry-After', '30');
    return c.json({ error: 'rate_limit_unavailable', message: 'Source health protection is temporarily unavailable' }, 503);
  }

  const rawId = c.req.param('softwareId');
  const platformParam = c.req.query('platform') ?? 'windows';
  if (!['windows', 'macos', 'linux'].includes(platformParam)) {
    return c.json({ error: 'invalid_platform', message: '平台参数非法' }, 400);
  }
  const platform = platformParam as UrlPlatform;
  const architectureParam = c.req.query('arch') ?? null;
  if (architectureParam && !VALID_ARCHITECTURES.includes(architectureParam as UrlArchitecture)) {
    return c.json({ error: 'invalid_architecture', message: 'CPU 架构参数非法' }, 400);
  }
  const architecture = architectureParam as UrlArchitecture | null;

  const syncedCatalog = await getSyncedCatalog(c.env, catalog);
  const software = findSoftware(syncedCatalog, rawId);
  if (!software) {
    return c.json({ error: 'not_found', message: 'Software not found' }, 404);
  }

  const version = software.version;
  // 历史版本只能使用服务端版本缓存已确认的资产，避免攻击者持续变换任意版本号绕过缓存。
  const requestedVersion = (c.req.query('version') ?? '').trim();
  if (requestedVersion && !VERSION_PATTERN.test(requestedVersion)) {
    return c.json({ error: 'invalid_version', message: '版本号格式非法' }, 400);
  }
  const historical = Boolean(requestedVersion && requestedVersion !== version);
  const probeVersion = historical ? requestedVersion : version;
  const cacheKey = `${CACHE_PREFIX}${software.id}:${platform}:${architecture ?? 'auto'}:${probeVersion}`;

  const cachedBody = await cachedJsonGet<Record<string, unknown>>(cacheKey, c.env);
  if (cachedBody) {
    c.header('Cache-Control', SOURCE_HEALTH_CACHE_CONTROL);
    return c.json({ ...(cachedBody as Record<string, unknown>), cached: true });
  }

  let downloadUrl: string | null;
  if (historical) {
    // 当前版本缓存仅保存已由版本接口确认的 GitHub Windows 资产；其他历史请求拒绝探测，
    // 下载本身仍可由受保护的 /download 路由处理，健康探测只是可选辅助信息。
    const knownHistoricalUrl = await resolveHistoricalVersionUrl(c.env, software, platform, requestedVersion, null);
    if (!knownHistoricalUrl) {
      return c.json({ error: 'unsupported_version', message: '历史版本未在服务端验证，无法探测下载源' }, 400);
    }
    downloadUrl = architecture
      ? resolveVersionedArchitectureUrl(software, platform, architecture, requestedVersion)
      : knownHistoricalUrl;
  } else {
    downloadUrl = resolveDownloadUrl(software, platform, architecture);
  }
  if (!downloadUrl) {
    c.header('Cache-Control', SOURCE_HEALTH_CACHE_CONTROL);
    return c.json({
      id: software.id,
      platform,
      architecture,
      version: probeVersion,
      checkedAt: new Date().toISOString(),
      cached: false,
      sources: [],
      reason: 'unsupported_platform',
    });
  }

  const candidates: Array<{ id: string; name: string; url: string }> = [
    { id: 'official', name: '官方源', url: downloadUrl },
  ];
  const seen = new Set([downloadUrl]);
  for (const mirror of MIRROR_RULES) {
    const url = applyRules(downloadUrl, mirror.rules, platform);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    candidates.push({ id: mirror.id, name: mirror.name, url });
    if (candidates.length >= MAX_CANDIDATES) break;
  }

  const results = await mapWithConcurrency(candidates, PROBE_CONCURRENCY, async (candidate) => {
      const probe = await probeSource(candidate.url);
      return { ...candidate, ...probe };
    });

  const body = {
    id: software.id,
    platform,
    architecture,
    version: probeVersion,
    checkedAt: new Date().toISOString(),
    sources: results,
  };
  await cachedJsonPut(cacheKey, body, CACHE_TTL_SECONDS, c.env);
  c.header('Cache-Control', SOURCE_HEALTH_CACHE_CONTROL);
  return c.json({ ...body, cached: false });
});

export default sources;
