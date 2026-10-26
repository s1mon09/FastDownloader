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
import { resolveDownloadUrl } from './download';

const sources = new Hono<{ Bindings: Env }>();

const catalog = catalogData as SoftwareEntry[];

/** 结果缓存时间（秒）：同一软件/平台/架构在 10 分钟内复用探测结果 */
const CACHE_TTL_SECONDS = 600;
/** 单源探测超时（毫秒） */
const PROBE_TIMEOUT_MS = 4500;
/** 缓存键前缀（结构变更时提升版本，避免旧缓存缺少新增字段） */
const CACHE_PREFIX = 'source-health:v2:';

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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    let resp = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'MirrorStation-Health/1.0' },
    });
    if (!resp.ok) {
      // HEAD 被拒（405/403 等）时再用范围请求确认文件是否真实存在
      resp = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MirrorStation-Health/1.0',
          Range: 'bytes=0-0',
        },
      });
      resp.body?.cancel().catch(() => {});
    }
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
    return {
      ok: resp.ok,
      status: resp.status,
      latency: Date.now() - start,
      acceptRanges,
      size,
    };
  } catch {
    return { ok: false, status: 0, latency: Date.now() - start, acceptRanges: false, size: null };
  } finally {
    clearTimeout(timer);
  }
}

sources.get('/:softwareId', async (c) => {
  const rawId = c.req.param('softwareId');
  const platformParam = c.req.query('platform') ?? 'windows';
  if (!['windows', 'macos', 'linux'].includes(platformParam)) {
    return c.json({ error: 'invalid_platform', message: '平台参数非法' }, 400);
  }
  const platform = platformParam as UrlPlatform;
  const architecture = (c.req.query('arch') ?? null) as UrlArchitecture | null;

  const syncedCatalog = await getSyncedCatalog(c.env, catalog);
  const software = findSoftware(syncedCatalog, rawId);
  if (!software) {
    return c.json({ error: 'not_found', message: 'Software not found' }, 404);
  }

  const version = software.version;
  // 历史版本探测：前端选中旧版本时按模板重建该版本的候选链接，而不是只测当前版本
  const requestedVersion = (c.req.query('version') ?? '').trim();
  const historical = /^[\w.+-]{1,40}$/.test(requestedVersion) && requestedVersion !== version;
  const probeVersion = historical ? requestedVersion : version;
  const cacheKey = `${CACHE_PREFIX}${software.id}:${platform}:${architecture ?? 'auto'}:${probeVersion}`;

  let cachedBody: unknown = null;
  try {
    cachedBody = await c.env.CATALOG_CACHE?.get(cacheKey, 'json');
  } catch {
    /* KV 读取失败时按未命中处理 */
  }
  if (cachedBody) {
    return c.json({ ...(cachedBody as Record<string, unknown>), cached: true });
  }

  const resolvedUrl = historical
    ? (architecture ? resolveVersionedArchitectureUrl(software, platform, architecture, requestedVersion) : null)
      ?? resolveVersionedPlatformUrl(software, platform, requestedVersion)
    : resolveDownloadUrl(software, platform, architecture);
  // 历史版本优先使用版本接口缓存的权威资产直链（修正重建出的 404 链接）
  const downloadUrl = historical
    ? await resolveHistoricalVersionUrl(c.env, software, platform, requestedVersion, resolvedUrl)
    : resolvedUrl;
  if (!downloadUrl) {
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
  }

  const results = await Promise.all(
    candidates.map(async (candidate) => {
      const probe = await probeSource(candidate.url);
      return { ...candidate, ...probe };
    }),
  );

  const body = {
    id: software.id,
    platform,
    architecture,
    version: probeVersion,
    checkedAt: new Date().toISOString(),
    sources: results,
  };
  try {
    await c.env.CATALOG_CACHE?.put(cacheKey, JSON.stringify(body), {
      expirationTtl: CACHE_TTL_SECONDS,
    });
  } catch {
    /* 缓存写入失败不影响本次结果返回 */
  }
  return c.json({ ...body, cached: false });
});

export default sources;
