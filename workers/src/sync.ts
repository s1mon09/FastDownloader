/**
 * 版本同步器
 *
 * 根据软件的 versionSync 配置从官网/GitHub 自动获取最新版本号，
 * 并用 platformUrls 模板生成各平台下载链接，覆盖 originalUrl。
 *
 * 同步结果优先写入 SYNC_STORE Durable Object 的按条目快照，并与游标/健康状态同事务提交；
 * 未绑定 DO 时回退 KV `catalog:synced:v2`，便于本地开发与兼容旧环境。
 * 同步流程：
 *   1. 以本地 catalog.json 为目录基准，并合并上次成功同步的快照
 *   2. 对每个 versionSync.type !== 'static' 的软件调用对应 fetcher
 *   3. 用新版本号替换 platformUrls 模板中的变量，得到各平台 URL
 *   4. 同时更新 originalUrl 为 windows 平台 URL（向后兼容）
 *   5. 写入 lastSyncedAt
 *   6. 结果与游标/健康状态在 SYNC_STORE 内原子提交；无 DO 时写 KV `catalog:synced:v2`
 *
 * 定时任务采用「分批」推进（见 syncBatch）：单次 cron 只同步一小批条目，
 * 用游标轮转，避免一次调用发出上百个子请求、超过 Cloudflare 单次调用的
 * 子请求上限，导致处理到中途后剩余条目全部失败（历史故障即为此）。
 * 游标/健康度/失败记录/重试队列由 SYNC_STORE（SQLite Durable Object）原子维护，
 * 未绑定该 DO 时回退到下方同名 KV key（本地开发与测试）。
 * syncAll 保留给管理员手动触发全量同步（可能超过单次子请求上限，仅适合小目录）。
 */
import type { Env, SoftwareEntry, Platform, PlatformUrls, VersionSync } from './types';
import { replaceVars, softwareSlug } from '../../shared/constants';
import {
  normalizeVersion,
  getByPath,
  findArrayItem,
  extractJsonVersion,
  compareVersions,
  comparePlainNumericVersions,
  extractVersionFromText,
} from '../../shared/sync';
import {
  applyBatchToState,
  applyFailuresToState,
  normalizeFailures,
  normalizeRetries,
  type SyncBatchCommit,
  type SyncCatalogUpdate,
  type SyncFailureMap,
  type SyncFailuresCommit,
  type SyncHealth,
  type SyncRetryMap,
  type SyncState,
} from './syncState';
import { SYNC_STORE_OBJECT_ID } from './syncStore';
import { isGitHubLimited, noteGitHubResponse } from './githubLimit';
import {
  isChecksumAssetName,
  normalizeChecksumText,
  parseChecksumManifest,
  pickChecksum,
} from './checksumManifest';

export { replaceVars, normalizeVersion };
export { derivePersistentFailures, SYNC_FAILURE_THRESHOLD } from './syncState';
export type {
  SyncFailureDetail,
  SyncFailureMap,
  SyncFailureRecord,
  SyncHealth,
  SyncRetryMap,
  SyncRetryRecord,
  SyncState,
} from './syncState';

/**
 * KV key：同步后的目录（覆盖本地 catalog）
 *
 * v2：本次为更多软件补充了官方 SHA256 校验和来源。旧 v1 快照的条目缺少
 * `checksums` 字段，而 getSyncedCatalog 会以快照为准清空本地新增字段，
 * 故提升版本号让旧快照自然失效，先以本地 catalog 的冷启动值对外提供服务，
 * 待下一次 cron 同步写入 v2 后再由官方校验和刷新。
 */
const SYNCED_CATALOG_KEY = 'catalog:synced:v2';
/**
 * 同步器负责维护、可从同步快照回填的字段。
 * 其余字段（name/description/size/installerType/historicalVersions 等）一律以本地 catalog 为准，
 * 避免旧快照覆盖本次部署新增的字段。
 */
const SYNCED_FIELDS = [
  'version',
  'releaseDate',
  'platformUrls',
  'originalUrl',
  'checksums',
  'sha256',
  'lastSyncedAt',
] as const;
/** 同步目录 TTL：25 小时（略大于每日 cron 周期，确保下次同步前一直有效） */
const SYNCED_CATALOG_TTL = 25 * 3600;
/**
 * 分批同步游标 KV key（仅 SYNC_STORE 未绑定/不可用时的回退路径）。
 * 与快照同 TTL，即使长时间无 cron（如暂停）也会自然失效、下次从 0 重新开始。
 */
const SYNC_CURSOR_KEY = 'catalog:sync:cursor';
/** 同步健康度 KV key（回退路径）：记录最近一批结果与整轮完成时间，供状态接口观测是否停滞 */
const SYNC_HEALTH_KEY = 'catalog:sync:health';
/**
 * 条目连续失败记录 KV key（回退路径）：id → { 连续失败次数, 最近错误, 最近失败时间 }。
 * 用于识别「长期失效的上游」（如某 json-api 源永久 404），单批健康度看不到这类问题。
 * 条目一旦同步成功即从记录中移除（连续计数清零）。
 */
const SYNC_FAILURES_KEY = 'catalog:sync:failures';
/** 单软件重试队列（回退路径）：失败条目不必等待完整游标轮转即可再次尝试。 */
const SYNC_RETRIES_KEY = 'catalog:sync:retries';
/** 健康度记录 TTL：7 天（留足时间，长时间停机后仍能查到「上次同步」时间以判定停滞） */
const SYNC_HEALTH_TTL = 7 * 24 * 3600;
/**
 * 单次 cron 调用的默认批大小。
 *
 * 每个条目通常只发起 1 个上游请求（版本未变时不探测链接），最坏情况
 * 约 4 个（版本获取 + 校验和 + HEAD/GET 探测）。取 10 可保证单批子请求数
 * 稳定在个位数到几十之间，安全低于 Cloudflare 单次调用的子请求上限。
 */
export const DEFAULT_SYNC_BATCH = 10;

/**
 * Cron 专用批次。单次 Worker 调用还会承担 IndexNow、KV 和部分条目的
 * 多次上游探测，因此比手动 API 的默认批次更保守。
 *
 * 取 8：目录约 140 个可自动同步条目，每 15 分钟一批，整轮约 4.5 小时转完
 * （新版本平均要等 2 小时左右进目录）。最坏约 8×4=32 个上游子请求，
 * 加上 IndexNow、镜像健康探测（每 30 分钟一次的 cron 约 +6）与 KV 读写，
 * 仍低于 Cloudflare 单次调用 50 个子请求的上限。
 */
export const CRON_SYNC_BATCH = 8;
/**
 * 单次调用可安全同步的条目数硬上限。
 *
 * 每个条目最坏约 4 个子请求（版本获取 + 校验和 + 链接探测），取 10 时最坏约 40 个，
 * 安全低于 Cloudflare 单次调用的子请求上限。用于兜底：
 *   - 手动全量同步（POST /api/sync 不带 ?batch）在条目数超过该值时直接拒绝，避免撞上限；
 *   - ?batch=<n> 的超大批次会被裁剪到该值。
 */
export const MAX_SYNC_BATCH = 10;

/**
 * 读取完整同步状态。
 *
 * 优先走 SQLite Durable Object：游标、健康度、失败记录与重试队列在一次请求
 * 内原子返回，避免分 4 次读 KV 时看到不同批次的数据。DO 未绑定（本地/测试）
 * 或只读请求失败时回退旧 KV key；同步提交在 DO 已绑定但故障时失败关闭。
 */
export async function getSyncState(env: Env): Promise<SyncState> {
  if (env.SYNC_STORE) {
    try {
      return await syncStoreRequest<SyncState>(env, '/state');
    } catch {
      // 只读状态接口可降级 KV；同步提交不会走该回退路径。
    }
  }
  return readKvSyncState(env);
}

async function readKvSyncState(env: Env): Promise<SyncState> {
  const [cursorRaw, healthRaw, failuresRaw, retriesRaw] = await Promise.all([
    env.CATALOG_CACHE.get(SYNC_CURSOR_KEY).catch(() => null),
    env.CATALOG_CACHE.get(SYNC_HEALTH_KEY).catch(() => null),
    env.CATALOG_CACHE.get(SYNC_FAILURES_KEY).catch(() => null),
    env.CATALOG_CACHE.get(SYNC_RETRIES_KEY).catch(() => null),
  ]);

  let cursor = 0;
  if (cursorRaw) {
    const n = Number(cursorRaw);
    if (Number.isFinite(n) && n >= 0) cursor = Math.floor(n);
  }

  let health: SyncHealth | null = null;
  try {
    health = healthRaw ? (JSON.parse(healthRaw) as SyncHealth) : null;
  } catch {
    health = null;
  }

  const parse = (raw: string | null): unknown => {
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  return {
    cursor,
    health,
    failures: normalizeFailures(parse(failuresRaw)),
    retries: normalizeRetries(parse(retriesRaw)),
  };
}

/** 仅在字段实际变化时写回旧 KV key（DO 回退路径使用，保持原有 TTL 语义） */
async function writeKvSyncState(env: Env, previous: SyncState, next: SyncState): Promise<void> {
  const writes: Promise<unknown>[] = [];
  if (next.cursor !== previous.cursor) {
    writes.push(env.CATALOG_CACHE.put(SYNC_CURSOR_KEY, String(next.cursor), {
      expirationTtl: SYNCED_CATALOG_TTL,
    }));
  }
  if (JSON.stringify(next.health) !== JSON.stringify(previous.health)) {
    writes.push(env.CATALOG_CACHE.put(SYNC_HEALTH_KEY, JSON.stringify(next.health), {
      expirationTtl: SYNC_HEALTH_TTL,
    }));
  }
  if (JSON.stringify(next.failures) !== JSON.stringify(previous.failures)) {
    writes.push(env.CATALOG_CACHE.put(SYNC_FAILURES_KEY, JSON.stringify(next.failures), {
      expirationTtl: SYNC_HEALTH_TTL,
    }));
  }
  if (JSON.stringify(next.retries) !== JSON.stringify(previous.retries)) {
    writes.push(env.CATALOG_CACHE.put(SYNC_RETRIES_KEY, JSON.stringify(next.retries), {
      expirationTtl: SYNC_HEALTH_TTL,
    }));
  }
  await Promise.all(writes);
}

/**
 * 提交一批同步状态。
 *
 * DO 路径在对象内部完成「读旧状态 → 合并 → 写回」，并把成功条目补丁放入同一事务。
 * DO 已绑定但故障时失败关闭，避免退回 KV 后重新产生并发整份覆盖；未绑定时才使用 KV 回退路径。
 */
async function commitSyncBatch(
  env: Env,
  commit: SyncBatchCommit,
  catalogUpdates?: SyncCatalogUpdate[],
): Promise<void> {
  if (env.SYNC_STORE) {
    // DO 已绑定时失败关闭：目录补丁与状态必须同事务，不能退回 KV 重新引入并发覆盖。
    await syncStoreRequest(env, '/commit', 'POST', { mode: 'batch', ...commit, catalogUpdates });
    forgetSyncedCatalogCache(env);
    return;
  }
  const previous = await readKvSyncState(env);
  await writeKvSyncState(env, previous, applyBatchToState(previous, commit));
}

/** 仅提交失败记录变化（单条同步路径使用） */
async function commitSyncFailures(
  env: Env,
  commit: SyncFailuresCommit,
  catalogUpdates?: SyncCatalogUpdate[],
): Promise<void> {
  if (env.SYNC_STORE) {
    await syncStoreRequest(env, '/commit', 'POST', { mode: 'failures', ...commit, catalogUpdates });
    forgetSyncedCatalogCache(env);
    return;
  }
  const previous = await readKvSyncState(env);
  await writeKvSyncState(env, previous, applyFailuresToState(previous, commit));
}

async function syncStoreRequest<T>(env: Env, path: string, method = 'GET', body?: unknown): Promise<T> {
  const namespace = env.SYNC_STORE;
  if (!namespace) throw new Error('SYNC_STORE not bound');
  const stub = namespace.get(namespace.idFromName(SYNC_STORE_OBJECT_ID));
  const response = await stub.fetch(`https://sync-store.internal${path}`, {
    method,
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const payload = await response.json().catch(() => null) as T | null;
  if (!response.ok || !payload) throw new Error(`sync store ${response.status}`);
  return payload;
}

/** 读取同步健康度（无记录或解析失败返回 null） */
export async function getSyncHealth(env: Env): Promise<SyncHealth | null> {
  return (await getSyncState(env)).health;
}

/** 读取条目连续失败记录（无记录或解析失败返回空对象） */
export async function getSyncFailures(env: Env): Promise<SyncFailureMap> {
  return (await getSyncState(env)).failures;
}

/** 读取单软件重试队列；无记录或旧格式按空队列处理。 */
export async function getSyncRetries(env: Env): Promise<SyncRetryMap> {
  return (await getSyncState(env)).retries;
}

/** 单个 fetcher 超时：10 秒 */
const FETCHER_TIMEOUT_MS = 10000;
/** GitHub API 基础 URL */
const GITHUB_API = 'https://api.github.com';
/** 链接探测超时：5 秒（探测只做兜底，超时即视为无法判定） */
const PROBE_TIMEOUT_MS = 5000;
/**
 * 链接探测使用的浏览器 UA。
 * 部分 CDN 对非浏览器 UA 直接返回 403，会把本可用的链接误判为不可用，
 * 故探测时伪装成常见浏览器。
 */
const PROBE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** 链接探测判读结果 */
export type ProbeVerdict = 'ok' | 'bad' | 'unknown';

/** GitHub Release API 响应（仅关注用到的字段） */
interface GitHubRelease {
  id?: number;
  tag_name: string;
  published_at?: string | null;
  assets?: Array<{ name: string; browser_download_url: string; digest?: string | null }>;
}

/** 最新版本号与可选官方发行日期 */
export interface VersionMetadata {
  version: string;
  releaseDate?: string;
  /** 从版本源直接捕获到的各平台完整下载地址（如 Azul / html-assets） */
  assetUrls?: Partial<Record<Platform, string>>;
}

/** 同步结果 */
export interface SyncResult {
  /** 软件 id */
  id: string;
  /** 是否成功 */
  ok: boolean;
  /** 旧版本号 */
  oldVersion?: string;
  /** 新版本号（成功时） */
  newVersion?: string;
  /** 错误信息（失败时） */
  error?: string;
  /** 链接可疑提示（成功但存在版本不一致 / 大小明显偏离等，不影响本次写入） */
  warning?: string;
}

/** 批量同步结果 */
export interface SyncBatchResult {
  /** 同步时间（ISO 字符串） */
  syncedAt: string;
  /** 成功数量 */
  success: number;
  /** 失败数量 */
  failed: number;
  /** 跳过数量（type=static） */
  skipped: number;
  /** 各软件同步详情 */
  results: SyncResult[];
}

/** 确定性失败（如 404 等 4xx）：重试无意义，立即上抛 */
class DeterministicFetchError extends Error {}

/** 可重试的瞬时错误：429（限流）与 5xx（上游抖动），4xx 其余为确定性失败 */
function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** 轻量 sleep，用于重试退避 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * 带超时与自动重试的 fetch
 *
 * Accept 头按目标站点区分：GitHub API 需要 application/vnd.github+json；
 * 其余站点一律发送通配 Accept（星号 / 星号），因为部分源对特定 Accept 会直接拒绝
 * （GitHub 专用 Accept 会被 python.org 返回 406，application/json 会被
 * zotero.org 返回 406），通配值兼容性最好且不影响 JSON 解析。
 *
 * 对「网络异常 / 超时 / 429 / 5xx」这类瞬时失败自动重试（默认 1 次，带抖动退避），
 * 提升同步成功率；404 等确定性失败立即抛出，不浪费请求。
 */
async function fetchWithTimeout(
  url: string,
  env: Env,
  timeoutMs = FETCHER_TIMEOUT_MS,
  retries = 1,
  extraHeaders: Record<string, string> = {},
  allowNotModified = false,
): Promise<Response> {
  const isGitHub = url.startsWith(GITHUB_API);
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    // 配额已耗尽：不再发起注定 403 的请求，交给调用方走 Atom / 旧缓存回退
    if (isGitHub && isGitHubLimited()) {
      throw new DeterministicFetchError(`GitHub API rate limit active; skipped ${url}`);
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        'User-Agent': 'MirrorDownloadStation/1.0 (https://github.com/mirror-download-station)',
        'Accept': isGitHub ? 'application/vnd.github+json' : '*/*',
        ...extraHeaders,
      };
      // 注入 GitHub Token 提升速率限制（匿名 60/h → 授权 5000/h）
      if (isGitHub && env.GITHUB_TOKEN) {
        headers['Authorization'] = `Bearer ${env.GITHUB_TOKEN}`;
      }
      const resp = await fetch(url, { signal: controller.signal, headers });
      if (isGitHub) noteGitHubResponse(resp);
      if (allowNotModified && resp.status === 304) return resp;
      if (resp.ok) return resp;
      // 限流 403/429 重试没有意义（reset 前配额不会恢复），直接失败以触发回退
      if (!isRetryableStatus(resp.status) || (isGitHub && isGitHubLimited())) {
        throw new DeterministicFetchError(`HTTP ${resp.status} for ${url}`);
      }
      // 可重试的状态码：释放响应体后进入退避重试
      try {
        await resp.body?.cancel();
      } catch {
        // ignore
      }
      lastError = new Error(`HTTP ${resp.status} for ${url}`);
    } catch (e) {
      // 确定性失败直接上抛；网络异常/超时/可重试状态码进入退避重试
      if (e instanceof DeterministicFetchError) throw e;
      lastError = e;
    } finally {
      clearTimeout(timeout);
    }
    if (attempt < retries) {
      // 指数退避 + 抖动，避免多个条目同时重试形成惊群
      await sleep(150 * 2 ** attempt + Math.floor(Math.random() * 100));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

interface GitHubJsonCache<T> {
  etag: string;
  data: T;
  cachedAt: string;
}

/**
 * GitHub API 的条件 GET：保留最近一次 JSON 和 ETag，未变化时用 304 复用正文。
 *
 * 缓存优先放 Cache API 而不是 KV：定时同步每轮会请求多个 GitHub 地址，
 * 免费版 KV 每日仅 1000 次写入，放在 KV 会占掉大半额度。
 * Cache API 按机房缓存，写入不消耗 KV 配额；测试环境没有 caches 时回退到 KV。
 */
async function fetchGitHubJson<T>(url: string, env: Env): Promise<T> {
  const cacheKey = `sync:github:etag:${encodeURIComponent(url)}`;
  const cacheUrl = `https://github-etag.internal/${encodeURIComponent(url)}`;
  const edgeCache = typeof caches !== 'undefined' ? caches.default : undefined;
  let cached: GitHubJsonCache<T> | null = null;
  try {
    if (edgeCache) {
      const hit = await edgeCache.match(cacheUrl);
      if (hit) cached = (await hit.json()) as GitHubJsonCache<T>;
    } else {
      cached = await env.CATALOG_CACHE.get<GitHubJsonCache<T>>(cacheKey, 'json');
    }
  } catch {
    // 缓存暂时不可用时继续直连 GitHub，不阻断本轮同步。
  }

  const resp = await fetchWithTimeout(
    url,
    env,
    FETCHER_TIMEOUT_MS,
    1,
    cached?.etag ? { 'If-None-Match': cached.etag } : {},
    true,
  );
  if (resp.status === 304 && cached) return cached.data;

  const data = (await resp.json()) as T;
  const etag = resp.headers.get('etag');
  if (etag) {
    const payload = JSON.stringify({ etag, data, cachedAt: new Date().toISOString() } satisfies GitHubJsonCache<T>);
    try {
      if (edgeCache) {
        await edgeCache.put(
          cacheUrl,
          new Response(payload, {
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'public, max-age=604800',
            },
          }),
        );
      } else {
        await env.CATALOG_CACHE.put(cacheKey, payload, { expirationTtl: 7 * 24 * 60 * 60 });
      }
    } catch {
      // ETag 缓存失败不应让已成功取得的 GitHub 数据同步失败。
    }
  }
  return data;
}

/**
 * 探测开关是否开启（逃生口）。
 *
 * 当探测因上游限流/风控大量误判时，可临时设置环境变量
 * SYNC_SKIP_PROBE=1/true 关闭探测，恢复「无条件写入新链接」的旧行为。
 */
function isProbeSkipped(env: Env): boolean {
  const flag = env.SYNC_SKIP_PROBE?.toLowerCase();
  return flag === '1' || flag === 'true';
}

/** 单次探测结果 */
export interface ProbeOutcome {
  verdict: ProbeVerdict;
  /** 文件总字节数（Content-Length 或 Content-Range 总长）；未知为 null */
  size: number | null;
}

/** 从响应头读取文件总大小：Range 响应取 Content-Range 的总长，否则取 Content-Length */
function readResponseSize(resp: Response): number | null {
  const range = resp.headers.get('content-range');
  if (range) {
    // 形如 "bytes 0-0/33230848"
    const m = /\/(\d+)\s*$/.exec(range);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  const length = resp.headers.get('content-length');
  if (length) {
    const n = Number(length);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/**
 * 单次探测：按状态码判读，网络异常/超时一律归为 unknown。
 * 只读状态码与大小，不读取响应体（GET 亦仅取 1 字节），避免浪费流量。
 */
async function probeOnce(url: string, method: 'HEAD' | 'GET'): Promise<ProbeOutcome> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { 'User-Agent': PROBE_UA, Accept: '*/*' };
    // GET 复判时只取首字节，避免拉取完整安装包
    if (method === 'GET') headers['Range'] = 'bytes=0-0';
    const resp = await fetch(url, { method, headers, redirect: 'follow', signal: controller.signal });
    const size = readResponseSize(resp);
    // 释放响应体，避免占用连接（HEAD 无 body，GET 仅 1 字节）
    try {
      await resp.body?.cancel();
    } catch {
      // ignore
    }
    if (resp.status === 200 || resp.status === 206) return { verdict: 'ok', size };
    if (resp.status === 404 || resp.status === 410) return { verdict: 'bad', size };
    return { verdict: 'unknown', size };
  } catch {
    // 超时 / DNS 失败 / 连接被重置等：无法判定，按 unknown 处理
    return { verdict: 'unknown', size: null };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 探测下载链接是否可用（同步前兜底，绝不阻断同步）。
 *
 * 版本同步会用新版本号重建 platformUrls，若上游 tag 命名规则变化
 * （去 v 前缀、改用 `release-` 前缀等），模板可能拼出 404 坏链接。
 * 这里在写入前做一次轻量探测：
 *   - 200/206              → 'ok'      确认可用，写入新链接
 *   - 404/410              → 'bad'     确认不存在，由调用方回退旧链接
 *   - 405/403/501/超时/异常 → 'unknown' 无法判定，按原样写入新链接
 *
 * HEAD 被拒（部分 CDN 不支持 HEAD）时用 GET + Range: bytes=0-0 复判，
 * 仍无法判定才归为 unknown。任何异常都被吞掉，保证同步流程不中断。
 */
export async function probeUrlVerdict(url: string, env: Env): Promise<ProbeVerdict> {
  return (await probeUrlDetails(url, env)).verdict;
}

/** 探测链接并返回可用性与文件大小（HEAD 被拒时用 Range GET 复核） */
export async function probeUrlDetails(url: string, env: Env): Promise<ProbeOutcome> {
  if (isProbeSkipped(env)) return { verdict: 'unknown', size: null };
  const head = await probeOnce(url, 'HEAD');
  if (head.verdict !== 'unknown') return head;
  const get = await probeOnce(url, 'GET');
  // GET 复核仍无法判定时，优先返回 HEAD 拿到的大小（可能仍可用）
  return get.verdict !== 'unknown' || get.size != null
    ? { verdict: get.verdict, size: get.size ?? head.size }
    : head;
}

/** URL 中的版本号片段（至少两段数字，允许 v/go 前缀与任意分隔符） */
const URL_VERSION_TOKEN = /(?:^|[^0-9.])(\d+(?:\.\d+){1,3})(?=$|[^0-9.]|\.(?=[^0-9]))/g;

/** 取版本号的数值核心（去掉 v/go 前缀后的数字部分），非数值版本返回 null */
function numericVersionCore(version: string): string | null {
  const m = /(\d+(?:\.\d+){1,3})/.exec(version.replace(/^v/i, '').replace(/^go/i, ''));
  return m ? m[1] : null;
}

/**
 * 交叉核对链接中的版本号是否与目录版本一致。
 *
 * 只做「能判定才判」：
 *   - 版本号不是纯数值（如 latest / 带构建元数据）→ 不判定
 *   - 链接里根本找不到版本号片段（如去点形式 7z2605）→ 不判定
 *   - 找到的片段与目录版本存在前缀关系（3.14 与 3.14.8）→ 视为一致
 * 用于拦截「版本号已更新、链接仍停在旧版本」这类拼接错误。
 */
export function urlVersionMatches(url: string, version: string): boolean {
  const core = numericVersionCore(version);
  if (!core) return true;
  // 先解码百分号转义：否则「Element%20Setup%201.12.30.exe」里的 %20 会与版本号粘连成 201.12.30
  const tokens = [...decodeUrl(url).matchAll(URL_VERSION_TOKEN)].map((m) => m[1]);
  if (tokens.length === 0) return true;
  return tokens.some(
    (t) => t === core || core.startsWith(`${t}.`) || t.startsWith(`${core}.`),
  );
}

/** 解码 URL 中的 %XX；遇到非法转义时退化为把转义序列替换成空格，避免整段匹配被破坏 */
function decodeUrl(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url.replace(/%[0-9A-Fa-f]{2}/g, ' ');
  }
}

/**
 * 探测到的文件大小与目录 size 偏差超过该比例时视为可疑。
 * 目录 size 为人工估算值，正常误差可达数个百分点，故阈值放宽到 50%，
 * 仅用于捕捉「200 但不是同一个文件」这类明显异常，不直接否决链接。
 */
const SIZE_MISMATCH_RATIO = 0.5;

/** 大小交叉校验：偏差过大时返回描述文案，无法比较（缺值）时返回 null */
export function describeSizeMismatch(expected: number | undefined, actual: number | null): string | null {
  if (!expected || expected <= 0 || actual == null || actual <= 0) return null;
  const diff = Math.abs(actual - expected) / expected;
  if (diff <= SIZE_MISMATCH_RATIO) return null;
  return `文件大小 ${actual} 与目录 ${expected} 相差 ${Math.round(diff * 100)}%`;
}

/** 只接受可验证的 ISO 日期/时间；日期-only 原样保留，时间统一为 UTC ISO 字符串。 */
export function normalizeReleaseDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
    const parsed = new Date(0);
    parsed.setUTCHours(0, 0, 0, 0);
    parsed.setUTCFullYear(year, month - 1, day);
    return parsed.getUTCFullYear() === year
      && parsed.getUTCMonth() === month - 1
      && parsed.getUTCDate() === day;
  };
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    return isValidCalendarDate(year, month, day) ? raw : undefined;
  }
  const dateTime = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.exec(raw);
  if (!dateTime || !isValidCalendarDate(Number(dateTime[1]), Number(dateTime[2]), Number(dateTime[3]))) return undefined;
  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp)) return undefined;
  return new Date(timestamp).toISOString();
}

/** 可选日期正则不应阻断版本同步；无匹配/无效日期只表示该源暂不提供日期。 */
function extractReleaseDateFromText(text: string, regex?: string): string | undefined {
  if (!regex) return undefined;
  try {
    const match = new RegExp(regex, 's').exec(text);
    return normalizeReleaseDate(match?.[1] ?? match?.[0]);
  } catch {
    return undefined;
  }
}

/**
 * 按 assetMatch 规则从 release.assets 中匹配各平台下载文件 URL。
 *
 * 每个平台用一个正则匹配 asset 名称（如 openjdk 的
 * `^OpenJDK25U-jdk_x64_windows_hotspot_.*\.zip$`），命中即取其
 * browser_download_url。正则非法或无匹配时该平台留空，由调用方回退模板。
 */
export function matchAssetUrls(
  assets: Array<{ name: string; browser_download_url: string }>,
  assetMatch: { windows?: string; macos?: string; linux?: string },
): Record<string, string> {
  const urls: Record<string, string> = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const pattern = assetMatch[plat];
    if (!pattern) continue;
    let re: RegExp;
    try {
      re = new RegExp(pattern);
    } catch {
      continue;
    }
    const hit = assets.find((a) => re.test(a.name));
    if (hit) urls[plat] = hit.browser_download_url;
  }
  return urls;
}

/**
 * 从 Release 资产的 digest 字段取各平台 SHA-256。
 *
 * GitHub 会对上传后的资产计算摘要（`sha256:<hex>`），这是平台侧的值，
 * 比自己解析校验和文件更可靠，也不需要额外请求。老资产该字段为 null。
 */
export function checksumsFromAssetDigests(
  assets: Array<{ name: string; browser_download_url: string; digest?: string | null }>,
  assetUrls: Record<string, string> | undefined,
): Partial<Record<'windows' | 'macos' | 'linux', string>> {
  if (!assetUrls) return {};
  const byUrl = new Map(assets.map((a) => [a.browser_download_url, a]));
  const result: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const url = assetUrls[plat];
    const digest = url ? byUrl.get(url)?.digest : undefined;
    if (typeof digest !== 'string') continue;
    const match = /^sha256:([a-f0-9]{64})$/i.exec(digest.trim());
    if (match) result[plat] = match[1].toLowerCase();
  }
  return result;
}

/**
 * 从校验和文件内容中解析出 SHA256 十六进制摘要。
 *
 * 具体格式（GNU / BSD / 纯摘要 / PGP clearsign）由 checksumManifest 统一处理，
 * 这里保留「指名文件」的语义：清单里没有该文件名就返回 null，绝不回退成
 * 第一个哈希，否则会把 A 平台的哈希挂到 B 平台的安装包上。
 */
export function parseChecksumFile(content: string, targetName?: string): string | null {
  if (!content.trim()) return null;
  const map = parseChecksumManifest(content);
  if (targetName) return pickChecksum(map, targetName);
  for (const hash of map.values()) return hash;
  return null;
}

/**
 * 按 checksumMatch 规则匹配校验和文件资产，并下载解析出各平台 SHA256。
 *
 * 与 matchAssetUrls 不同，这里需要真正 GET 校验和文件的内容（体积很小）。
 * 单个平台解析失败不影响其他平台。
 */
export async function fetchChecksums(
  assets: Array<{ name: string; browser_download_url: string }>,
  checksumMatch: { windows?: string; macos?: string; linux?: string },
  env: Env,
  assetNames: Partial<Record<'windows' | 'macos' | 'linux', string>> = {},
): Promise<Partial<Record<'windows' | 'macos' | 'linux', string>>> {
  const result: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
  await Promise.all(
    (['windows', 'macos', 'linux'] as const).map(async (plat) => {
      const pattern = checksumMatch[plat];
      if (!pattern) return;
      let re: RegExp;
      try {
        re = new RegExp(pattern);
      } catch {
        return;
      }
      const hit = assets.find((a) => re.test(a.name));
      if (!hit) return;
      try {
        const resp = await fetchWithTimeout(hit.browser_download_url, env, 5000);
        const hash = parseChecksumFile(await resp.text(), assetNames[plat]);
        if (hash) result[plat] = hash;
      } catch {
        // 单个校验和文件拉取失败：静默跳过，不阻断版本同步
      }
    }),
  );
  return result;
}

/**
 * 从 Sigstore bundle 中取出 SHA-256。
 *
 * Python 官方对每个安装包只发 `<file>.sigstore`（application/vnd.dev.sigstore.bundle），
 * 其中 messageSignature.messageDigest 就是产物的 SHA-256（base64）。
 */
export function parseSigstoreDigest(content: string): string | null {
  try {
    const bundle = JSON.parse(content) as {
      messageSignature?: { messageDigest?: { algorithm?: string; digest?: string } };
    };
    const digest = bundle.messageSignature?.messageDigest;
    if (digest?.algorithm !== 'SHA2_256' || typeof digest.digest !== 'string') return null;
    const binary = atob(digest.digest);
    let hex = '';
    for (let i = 0; i < binary.length; i++) {
      hex += binary.charCodeAt(i).toString(16).padStart(2, '0');
    }
    return /^[a-f0-9]{64}$/.test(hex) ? hex : null;
  } catch {
    return null;
  }
}

/**
 * 从「安装包同 URL 的侧车文件」取 SHA-256。
 *
 * 依次尝试 `<url>.sigstore` 与 `<url>.sha256`，单个平台失败不影响其他平台。
 * 仅在 versionSync.checksumSidecar 为 true 时调用。
 */
export async function fetchSidecarChecksums(
  urls: Partial<Record<'windows' | 'macos' | 'linux', string>>,
  version: string,
  env: Env,
): Promise<Partial<Record<'windows' | 'macos' | 'linux', string>>> {
  const result: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
  await Promise.all(
    (['windows', 'macos', 'linux'] as const).map(async (plat) => {
      const raw = urls[plat];
      if (!raw) return;
      const url = replaceVars(raw, version);
      for (const suffix of ['.sigstore', '.sha256'] as const) {
        try {
          const resp = await fetchWithTimeout(`${url}${suffix}`, env, 5000);
          const text = await resp.text();
          const hash = suffix === '.sigstore' ? parseSigstoreDigest(text) : parseChecksumFile(text);
          if (hash) {
            result[plat] = hash;
            return;
          }
        } catch {
          // 侧车不存在是常态
        }
      }
    }),
  );
  return result;
}

/**
 * 从「多行校验和文本文件」中按文件名正则挑出各平台 SHA256。
 *
 * 文件格式：每行「<hash>  <filename>」（Node.js SHASUMS256.txt 等）。
 * 版本号可能出现在文件名中，故 url 与 fileMatch 均先做变量替换。
 */
export async function fetchChecksumsFromText(
  urlTemplate: string,
  fileMatch: { windows?: string; macos?: string; linux?: string },
  version: string,
  env: Env,
): Promise<Partial<Record<'windows' | 'macos' | 'linux', string>>> {
  const url = replaceVars(urlTemplate, version);
  const resp = await fetchWithTimeout(url, env, 8000);
  const lines = normalizeChecksumText(await resp.text()).split(/\r?\n/);
  const result: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const pattern = fileMatch[plat];
    if (!pattern) continue;
    let re: RegExp;
    try {
      re = new RegExp(replaceVars(pattern, version));
    } catch {
      continue;
    }
    const line = lines.find((l) => re.test(l));
    if (!line) continue;
    const hash = parseChecksumFile(line);
    if (hash) result[plat] = hash;
  }
  return result;
}

/**
 * 从「内联 sha256 的 JSON 文件列表」中按文件名正则挑出各平台 SHA256。
 *
 * 适用于 Go 的 `?mode=json`（`0.files[].{filename,sha256}`）等结构。
 */
export async function fetchChecksumsFromJson(
  url: string,
  cfg: {
    array: string;
    filenameField?: string;
    hashField?: string;
    match: { windows?: string; macos?: string; linux?: string };
  },
  env: Env,
): Promise<Partial<Record<'windows' | 'macos' | 'linux', string>>> {
  const resp = await fetchWithTimeout(url, env, 8000);
  return parseChecksumsFromJson((await resp.json()) as unknown, cfg);
}

function parseChecksumsFromJson(
  root: unknown,
  cfg: {
    array: string;
    filenameField?: string;
    hashField?: string;
    match: { windows?: string; macos?: string; linux?: string };
  },
): Partial<Record<'windows' | 'macos' | 'linux', string>> {
  const arr = getByPath(root, cfg.array);
  if (!Array.isArray(arr)) return {};
  const nameField = cfg.filenameField ?? 'filename';
  const hashField = cfg.hashField ?? 'sha256';
  const result: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const pattern = cfg.match[plat];
    if (!pattern) continue;
    let re: RegExp;
    try {
      re = new RegExp(pattern);
    } catch {
      continue;
    }
    const hit = arr.find((item) => {
      const name = (item as Record<string, unknown>)?.[nameField];
      return typeof name === 'string' && re.test(name);
    }) as Record<string, unknown> | undefined;
    const hash = hit?.[hashField];
    if (typeof hash === 'string' && /^[a-fA-F0-9]{64}$/.test(hash)) {
      result[plat] = hash.toLowerCase();
    }
  }
  return result;
}

/**
 * 从 GitHub 官方 Atom 发布流取最新正式版 tag（不消耗 API 配额）。
 *
 * 用于匿名 API 配额（60/h，Cloudflare 出口 IP 共享）被限流时的版本兜底：
 * Atom 静态订阅源无需鉴权、不计配额，但条目不含 assets，故仅用于「不依赖
 * assetMatch」的软件。返回版本号与可用发布时间；解析失败返回 null。
 */
async function fetchLatestTagFromAtom(repo: string, env: Env): Promise<VersionMetadata | null> {
  // 兜底请求自身不再重试，避免与主请求叠加放大延迟
  const resp = await fetchWithTimeout(`https://github.com/${repo}/releases.atom`, env, 8000, 0);
  const xml = await resp.text();
  // 每个 <entry> 一个发布，按出现顺序取第一个正式版（Atom 流不区分 prerelease，按常见后缀过滤）
  for (const block of xml.split('<entry>').slice(1)) {
    const link = block.match(/href="([^"]*\/releases\/tag\/[^"]+)"/);
    if (!link) continue;
    const rawTag = decodeURIComponent(link[1].split('/releases/tag/')[1] ?? '');
    if (!rawTag) continue;
    if (/[-.](rc|alpha|beta|pre|preview|dev|nightly|canary)\d*$/i.test(rawTag)) continue;
    const published = block.match(/<published>([^<]+)<\/published>/);
    const updated = block.match(/<updated>([^<]+)<\/updated>/);
    return {
      version: normalizeVersion(rawTag),
      releaseDate: normalizeReleaseDate(published?.[1] ?? updated?.[1]),
    };
  }
  return null;
}

/**
 * 转义正则元字符，用于按资产文件名精确构造校验和匹配规则。
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 与安装包同名的校验和文件后缀（.sha256 / .sha256.txt / .sha256sum / .checksum） */
const SAME_NAME_CHECKSUM_SUFFIX = '\\.(sha256|sha256sum|checksum|hash)(\\.txt)?';

/**
 * 未配置 checksumMatch 时，自动从发布资产中推断校验和文件。
 *
 * 只需拿已匹配到的各平台安装包文件名去「同名 + .sha256 后缀」资产里找，
 * 因此无需按软件逐个配置；找不到则返回 undefined。
 */
export function inferChecksumMatch(
  assets: Array<{ name: string; browser_download_url: string }>,
  assetUrls?: Record<string, string>,
): { windows?: string; macos?: string; linux?: string } | undefined {
  if (!assetUrls) return undefined;
  const byUrl = new Map(assets.map((a) => [a.browser_download_url, a.name]));
  const result: { windows?: string; macos?: string; linux?: string } = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const url = assetUrls[plat];
    const name = url ? byUrl.get(url) : undefined;
    if (!name) continue;
    const pattern = `^${escapeRegExp(name)}${SAME_NAME_CHECKSUM_SUFFIX}$`;
    let re: RegExp;
    try {
      re = new RegExp(pattern, 'i');
    } catch {
      continue;
    }
    if (assets.some((a) => re.test(a.name))) result[plat] = pattern;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * 从全局校验和清单中解析各平台 SHA256。
 *
 * 发布页常见「SHA256SUMS」「checksums.txt」「xxx_sha256_checksums.txt」这类汇总
 * 文件，每行「<hash>  <filename>」。先按文件名正则挑行，失败再用清单映射兜底
 * （兼容 PGP clearsign、BSD 风格与 `*` 前缀）。
 */
export async function fetchGlobalChecksums(
  assets: Array<{ name: string; browser_download_url: string }>,
  assetUrls: Record<string, string> | undefined,
  env: Env,
): Promise<Partial<Record<'windows' | 'macos' | 'linux', string>>> {
  if (!assetUrls) return {};
  const byUrl = new Map(assets.map((a) => [a.browser_download_url, a.name]));
  const fileMatch: { windows?: string; macos?: string; linux?: string } = {};
  const names: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
  for (const plat of ['windows', 'macos', 'linux'] as const) {
    const url = assetUrls[plat];
    const name = url ? byUrl.get(url) : undefined;
    if (!name) continue;
    fileMatch[plat] = `(^|[\\s*])${escapeRegExp(name)}$`;
    names[plat] = name;
  }
  if (Object.keys(fileMatch).length === 0) return {};

  const lists = assets.filter((a) => isChecksumAssetName(a.name));
  for (const list of lists.slice(0, 4)) {
    try {
      const resp = await fetchWithTimeout(list.browser_download_url, env, 5000);
      const text = await resp.text();
      const lines = text.split(/\r?\n/);
      const checksums: Partial<Record<'windows' | 'macos' | 'linux', string>> = {};
      const map = parseChecksumManifest(text);
      for (const plat of ['windows', 'macos', 'linux'] as const) {
        const name = names[plat];
        const pattern = fileMatch[plat];
        if (!name || !pattern) continue;
        let re: RegExp;
        try {
          re = new RegExp(pattern);
        } catch {
          continue;
        }
        // 先按行正则（清单里可能带额外说明），再用文件名映射兜底
        const line = lines.find((l) => re.test(l));
        const hash = (line ? parseChecksumFile(line) : null) ?? pickChecksum(map, name);
        if (hash) checksums[plat] = hash;
      }
      if (Object.keys(checksums).length > 0) return checksums;
    } catch {
      // 单个清单拉取/解析失败时尝试下一个，不阻断版本同步
    }
  }
  return {};
}

/**
 * 单个 release 资产分页拉取的页数上限。
 *
 * GitHub 的 release 内联 `assets` 数组会被截断（多资产仓库只能看到前若干个），
 * 需要额外的 `/releases/:id/assets` 分页接口补全。单页最多 100 个，
 * 取 3 页足以覆盖绝大多数仓库，避免对超大 release 无限翻页消耗子请求。
 */
const MAX_ASSET_PAGES = 3;

/**
 * 分页拉取某个 release 的全部资产。
 *
 * 已匹配到 assetMatch 配置的全部平台时提前结束，减少无谓请求。
 * 任何一页失败都会上抛，由调用方决定是否降级为内联资产列表。
 */
async function fetchAllReleaseAssets(
  repo: string,
  releaseId: number,
  env: Env,
  assetMatch?: VersionSync['assetMatch'],
): Promise<Array<{ name: string; browser_download_url: string }>> {
  const all: Array<{ name: string; browser_download_url: string }> = [];
  for (let page = 1; page <= MAX_ASSET_PAGES; page++) {
    const list = await fetchGitHubJson<Array<{ name: string; browser_download_url: string }>>(
      `${GITHUB_API}/repos/${repo}/releases/${releaseId}/assets?per_page=100&page=${page}`,
      env,
    );
    if (!Array.isArray(list) || list.length === 0) break;
    all.push(...list);
    if (assetMatch && Object.keys(matchAssetUrls(all, assetMatch)).length >= Object.keys(assetMatch).length) {
      break;
    }
    if (list.length < 100) break;
  }
  return all;
}

/**
 * 调用 GET /repos/{repo}/releases/latest，解析 tag_name 作为版本号。
 * 若配置了 assetMatch，则从 assets 中匹配各平台文件 URL；
 * 否则使用 platformUrls 模板 + {version} 替换。
 *
 * 校验和优先级：显式 checksumMatch → 同名 .sha256 资产 → 全局校验和清单。
 * 后两者为自动推断，让未显式配置的 GitHub 条目也能拿到官方 SHA256。
 *
 * 主请求失败且该条目不依赖 assetMatch 时，回退到官方 Atom 发布流取版本号
 * （应对 GitHub API 被限流）；依赖 assetMatch 的条目无法用 Atom 兜底
 * （会只更新版本号却不更新下载链接，导致版本与链接不一致），故直接失败。
 */
async function fetchGitHubLatest(
  repo: string,
  env: Env,
  assetMatch?: VersionSync['assetMatch'],
  checksumMatch?: VersionSync['checksumMatch'],
  releaseTagExtract?: VersionSync['releaseTagExtract'],
  versionRegex?: VersionSync['versionRegex'],
): Promise<{
  version: string;
  releaseDate?: string;
  assetUrls?: Record<string, string>;
  checksums?: Partial<Record<'windows' | 'macos' | 'linux', string>>;
}> {
  let data: GitHubRelease;
  try {
    data = await fetchGitHubJson<GitHubRelease>(`${GITHUB_API}/repos/${repo}/releases/latest`, env);
    if (!data.tag_name) {
      throw new Error('GitHub release missing tag_name');
    }
  } catch (e) {
    // 仅版本获取失败才兜底；依赖 assetMatch 的条目无法用 Atom 兜底（会版本/链接不一致）
    if (assetMatch) throw e;
    // Atom 兜底解析失败时保留原始错误，便于诊断
    const tag = await fetchLatestTagFromAtom(repo, env).catch(() => null);
    if (!tag) throw e;
    return tag;
  }
  let assets = data.assets ?? [];
  let assetUrls = assetMatch ? matchAssetUrls(assets, assetMatch) : undefined;
  // GitHub 的 release 内联资产列表会被截断（单个 release 资产数上限很低），
  // 多资产仓库（如 Temurin 有 200+ 个）会匹配不到目标文件，导致版本号更新、
  // 链接却停在旧版本。这里在缺平台时按 release id 分页拉取完整资产再匹配。
  const assetMissing = assetMatch
    ? Object.keys(assetMatch).some((p) => !assetUrls?.[p as keyof typeof assetUrls])
    : false;
  if (assetMatch && assetMissing && typeof data.id === 'number') {
    try {
      const full = await fetchAllReleaseAssets(repo, data.id, env, assetMatch);
      const fullUrls = matchAssetUrls(full, assetMatch);
      // 以「匹配到的平台数」判断是否补齐成功（内联列表可能长度不为 0 却缺少目标文件）
      if (Object.keys(fullUrls).length > Object.keys(assetUrls ?? {}).length) {
        assets = full;
        assetUrls = fullUrls;
      }
    } catch {
      // 完整资产拉取失败：维持内联结果，由同步的版本一致性校验兜底告警
    }
  }
  let checksums: Partial<Record<'windows' | 'macos' | 'linux', string>> | undefined;
  // 各平台二进制资产名：多文件校验和清单需要按文件名挑出对应哈希
  const nameByUrl = new Map(assets.map((asset) => [asset.browser_download_url, asset.name]));
  const platformAssetNames: Partial<Record<'windows' | 'macos' | 'linux', string>> = {
    windows: assetUrls?.windows ? nameByUrl.get(assetUrls.windows) : undefined,
    macos: assetUrls?.macos ? nameByUrl.get(assetUrls.macos) : undefined,
    linux: assetUrls?.linux ? nameByUrl.get(assetUrls.linux) : undefined,
  };
  if (checksumMatch) {
    checksums = await fetchChecksums(assets, checksumMatch, env, platformAssetNames);
  } else {
    // 平台侧 digest 优先（GitHub 计算），缺的平台再用同名 .sha256 / 汇总清单补齐
    const fromDigest = checksumsFromAssetDigests(assets, assetUrls);
    const covered = Object.keys(fromDigest).length;
    if (covered > 0 && covered === Object.keys(assetUrls ?? {}).length) {
      checksums = fromDigest;
    } else {
      const inferred = inferChecksumMatch(assets, assetUrls);
      const fromFiles = inferred
        ? await fetchChecksums(assets, inferred, env, platformAssetNames)
        : await fetchGlobalChecksums(assets, assetUrls, env);
      checksums = { ...fromFiles, ...fromDigest };
    }
  }
  let version = data.tag_name;
  if (releaseTagExtract) {
    let pattern: RegExp;
    try {
      pattern = new RegExp(releaseTagExtract);
    } catch (e) {
      throw new Error(`Invalid releaseTagExtract "${releaseTagExtract}": ${e instanceof Error ? e.message : e}`);
    }
    const match = pattern.exec(data.tag_name);
    if (!match?.[1]) {
      throw new Error(`Release tag "${data.tag_name}" did not match releaseTagExtract "${releaseTagExtract}"`);
    }
    version = match[1];
  }
  // 部分仓库的 tag 只描述发行渠道（如 Dragonwell 的
  // dragonwell-extended-21.0.13.1.14+2_jdk-21.0.13.1-ga），与安装包内版本号
  // 不一致；此时从已匹配的资产文件名中提取真实版本号。
  if (versionRegex) {
    const byUrl = new Map(assets.map((a) => [a.browser_download_url, a.name]));
    const assetName = (['windows', 'macos', 'linux'] as const)
      .map((p) => (assetUrls?.[p] ? byUrl.get(assetUrls[p] as string) : undefined))
      .find((name): name is string => Boolean(name));
    if (!assetName) {
      throw new Error('versionRegex requires at least one assetMatch hit');
    }
    const matched = new RegExp(versionRegex).exec(assetName);
    if (!matched) {
      throw new Error(`Asset "${assetName}" did not match versionRegex "${versionRegex}"`);
    }
    version = matched[1] ?? matched[0];
  }
  return {
    version,
    releaseDate: normalizeReleaseDate(data.published_at),
    assetUrls,
    checksums,
  };
}

/**
 * GitHub tag 分页扫描上限。
 *
 * 部分仓库的 tag 列表中混有大量同类产品线（如 mysql/mysql-server 同时有
 * `mysql-cluster-*` 与 `mysql-*`），目标版本线可能不在第一页；最多扫描 5 页
 * 并提前在首个命中的页面停止，避免无谓消耗子请求。
 */
const MAX_TAG_PAGES = 5;

/**
 * 从 GitHub Tags API 取符合 tagRegex 的最新版本（type=github-tags）。
 *
 * 适用场景：仓库不使用 GitHub Releases，但 tag 内嵌版本号。
 * 返回顺序按提交时间倒序，因此找到首个含匹配的页面即可覆盖该版本线；
 * 同页多个匹配按版本号数值取最大，避免命中旧补丁。
 */
export async function fetchGitHubLatestTag(
  repo: string,
  tagRegex: string,
  env: Env,
): Promise<VersionMetadata> {
  let pattern: RegExp;
  try {
    pattern = new RegExp(tagRegex);
  } catch (e) {
    throw new Error(`Invalid tagRegex "${tagRegex}": ${e instanceof Error ? e.message : String(e)}`);
  }

  const matches: string[] = [];
  for (let page = 1; page <= MAX_TAG_PAGES; page++) {
    const tags = await fetchGitHubJson<Array<{ name?: string }>>(
      `${GITHUB_API}/repos/${repo}/tags?per_page=100&page=${page}`,
      env,
    );
    if (!Array.isArray(tags) || tags.length === 0) break;
    for (const tag of tags) {
      if (typeof tag?.name !== 'string') continue;
      const matched = pattern.exec(tag.name);
      if (matched) matches.push(matched[1] ?? matched[0]);
    }
    // tag 列表按提交时间倒序：首个命中页已包含该版本线的最新标签
    if (matches.length > 0) break;
    if (tags.length < 100) break;
  }

  if (matches.length === 0) {
    throw new Error(`No tag in ${repo} matched tagRegex "${tagRegex}"`);
  }
  const numeric = matches.filter((value) => /^\d+(?:\.\d+){0,5}$/.test(value));
  if (numeric.length === 0) return { version: matches[0] };
  return {
    version: numeric.reduce((latest, value) =>
      comparePlainNumericVersions(value, latest) > 0 ? value : latest),
  };
}

/**
 * 按 pick.where 从数组响应中挑出目标元素。
 *
 * 支持两种条件值：
 *   - 字面量（string/number/boolean）：严格相等
 *   - 以 `^` 开头的字符串：按正则匹配（用于排除同类但不相关的前缀，
 *     如 python.org 的列表里同时有 "Python 3.14.8" 与 "Python install manager"）
 */
function pickFromArray(
  data: unknown,
  where: Record<string, string | number | boolean>,
): unknown {
  if (!Array.isArray(data)) {
    throw new Error('pick.where requires an array response');
  }
  const conditions = Object.entries(where);
  const hit = findArrayItem(data, where);
  if (hit === undefined) {
    throw new Error(`No item matched pick.where (${conditions.map(([k]) => k).join(',')})`);
  }
  return hit;
}

/**
 * JSON API fetcher
 *
 * 调用任意 JSON API，按 jsonPath.version 提取版本号。
 *
 * 可选 pick 用于「响应是列表且顺序不可控」的接口：先按 where 挑元素，
 * 再从该元素按 jsonPath 取值；若取到的是含版本号的长字符串（如
 * "Python 3.14.8"），可用 extract 正则提取出纯版本号。
 */
export async function fetchJsonApiMetadata(
  url: string,
  versionPath: string,
  env: Env,
  pick?: VersionSync['pick'],
  releaseDatePath?: string,
  options?: {
    /** 版本字段为数组时的连接符（默认 `.`） */
    versionJoin?: string;
    /** 各平台资产选择规则：按 where 挑元素、按 urlPath 取下载地址 */
    platformPicks?: VersionSync['platformPick'];
    /** 同步调用方可复用同一 JSON 响应解析校验和，避免二次请求 */
    onJson?: (data: unknown) => void;
  },
): Promise<VersionMetadata> {
  const resp = await fetchWithTimeout(url, env);
  const data: unknown = await resp.json();
  options?.onJson?.(data);
  // pick.from 用于把「嵌套在对象属性下的数组」取出来再筛选（如 { releases: [...] }）
  const listSource = pick?.from ? getByPath(data, pick.from) : data;
  const platformPicks = options?.platformPicks;
  // 版本元素来源：显式 pick.where 优先；否则复用 windows 平台规则，避免同一元素重复筛选
  const where = pick?.where ?? platformPicks?.windows?.where;
  const root = where ? pickFromArray(listSource, where) : listSource;
  const version = extractJsonVersion(root, versionPath, {
    extract: pick?.extract,
    versionJoin: options?.versionJoin,
  });
  const releaseDate = releaseDatePath
    ? normalizeReleaseDate(getByPath(root, releaseDatePath))
    : undefined;
  if (version === undefined) {
    throw new Error(`Version path "${versionPath}" did not resolve to string`);
  }

  let assetUrls: Partial<Record<Platform, string>> | undefined;
  if (platformPicks) {
    assetUrls = {};
    for (const [platform, rule] of Object.entries(platformPicks)) {
      if (!rule) continue;
      const item = pickFromArray(listSource, rule.where);
      const captured = getByPath(item, rule.urlPath);
      if (typeof captured !== 'string' || !captured) {
        throw new Error(
          `platformPick.${platform}.urlPath "${rule.urlPath}" did not resolve to string`,
        );
      }
      assetUrls[platform as Platform] = captured;
    }
  }
  return { version, releaseDate, assetUrls };
}

/** 保留历史版本工具等既有调用者所需的版本号字符串接口。 */
export async function fetchJsonApi(
  url: string,
  versionPath: string,
  env: Env,
  pick?: VersionSync['pick'],
): Promise<string> {
  return (await fetchJsonApiMetadata(url, versionPath, env, pick)).version;
}

/**
 * 文本 / HTML 抓取 fetcher
 *
 * 调用任意返回纯文本或 HTML 的 URL，用 regex 从响应中提取版本号。
 * 适用于没有 JSON 接口、但页面/文本中存在稳定版本串的上游
 * （如 FileZilla 官网新闻、nmap dist 目录列表、Rust channel TOML）。
 *
 * regex 取「第 1 个捕获组」；编译时附加 `s` 标志，使 `.` 可跨行。
 * 未配置捕获组或未匹配到时报错（不静默写入错误版本号）。
 *
 * highest=true 时改用全局匹配，收集所有候选并取版本号最大者，
 * 适用于「目录 listing / 下载页同时列出多个版本」的上游（如 Blender 目录），
 * 避免「第 1 个匹配恰是旧版本」导致的降级。
 */
export async function fetchTextMetadata(
  url: string,
  regex: string,
  env: Env,
  highest = false,
  releaseDateRegex?: string,
  userAgent?: string,
): Promise<VersionMetadata> {
  const resp = await fetchWithTimeout(
    url,
    env,
    undefined,
    1,
    userAgent ? { 'User-Agent': userAgent } : {},
  );
  const text = await resp.text();
  const version = extractVersionFromText(text, regex, highest, url);
  return { version, releaseDate: extractReleaseDateFromText(text, releaseDateRegex) };
}

/** 页面抓取使用的浏览器 UA：部分官网（如 VirtualBox wiki）对爬虫 UA 返回精简页 */
const HTML_PAGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/**
 * HTML 资产页面抓取（type=html-assets）
 *
 * 一次（或按平台分页面）抓取官网下载页，同时提取版本号与各平台完整下载地址。
 *
 * 适用场景：上游没有 JSON/Release API，且下载文件名里嵌着无法由版本号推导的
 * 构建号/日期/哈希（如 VirtualBox 的 `175245`），只能用「抓当前页面的真实链接」
 * 来跟随最新版本。
 *
 * 任一已配置平台的 regex 未命中都会抛错，而不是静默保留旧链接：
 * 页面结构变化时应让同步失败并出现在健康度面板中，避免用户下载到旧版本。
 */
export async function fetchHtmlAssetMetadata(
  sync: VersionSync,
  env: Env,
): Promise<VersionMetadata> {
  if (!sync.url || !sync.versionRegex) {
    throw new Error('html-assets requires url and versionRegex');
  }
  const pages = new Map<string, Promise<string>>();
  const load = (url: string): Promise<string> => {
    let pending = pages.get(url);
    if (!pending) {
      pending = fetchWithTimeout(url, env, undefined, 1, { 'User-Agent': HTML_PAGE_UA })
        .then((resp) => resp.text());
      pages.set(url, pending);
    }
    return pending;
  };

  const page = await load(sync.url);
  const version = extractVersionFromText(page, sync.versionRegex, false, sync.url);

  const assetUrls: Partial<Record<Platform, string>> = {};
  for (const [platform, rule] of Object.entries(sync.assets ?? {})) {
    if (!rule?.regex) continue;
    const text = rule.url ? await load(rule.url) : page;
    const captured = extractAssetUrl(text, rule.regex, platform);
    assetUrls[platform as Platform] = captured;
  }
  if (Object.keys(assetUrls).length === 0) {
    throw new Error('html-assets did not capture any download URL');
  }
  return { version, assetUrls };
}

/**
 * 跟随「最新版」下载地址，从最终跳转地址提取版本号（type=redirect）
 *
 * 适用于链接本身永远是 latest（如 LM Studio 的 /download/.../latest/...），
 * 但服务端 302 到带版本号的具体文件。拿到响应头后立即取消响应体，
 * 避免为检查版本而下载整个安装包。
 */
export async function fetchRedirectMetadata(
  url: string,
  versionRegex: string,
  env: Env,
): Promise<VersionMetadata> {
  const resp = await fetchWithTimeout(url, env, undefined, 1, { 'User-Agent': HTML_PAGE_UA });
  const finalUrl = resp.url || url;
  try {
    await resp.body?.cancel();
  } catch {
    /* 释放响应体失败不影响版本提取 */
  }
  let matched: RegExpExecArray | null;
  try {
    matched = new RegExp(versionRegex, 's').exec(finalUrl);
  } catch (e) {
    throw new Error(`Invalid redirect versionRegex "${versionRegex}": ${e instanceof Error ? e.message : e}`);
  }
  if (!matched) {
    throw new Error(`Final URL "${finalUrl}" did not match versionRegex "${versionRegex}"`);
  }
  return { version: matched[1] ?? matched[0] };
}

/** 从页面文本中捕获完整下载地址，并拒绝非 HTTPS 结果 */
function extractAssetUrl(text: string, regex: string, platform: string): string {
  let re: RegExp;
  try {
    re = new RegExp(regex, 's');
  } catch (e) {
    throw new Error(
      `Invalid assets.${platform}.regex "${regex}": ${e instanceof Error ? e.message : e}`,
    );
  }
  const matched = re.exec(text);
  const url = matched?.[1] ?? matched?.[0];
  if (!url) {
    throw new Error(`assets.${platform}.regex did not match any URL`);
  }
  if (!/^https:\/\//i.test(url)) {
    throw new Error(`assets.${platform} captured a non-HTTPS URL: ${url.slice(0, 120)}`);
  }
  return url;
}

/** 保留历史版本工具与现有测试所需的版本号字符串接口。 */
export async function fetchTextRegex(
  url: string,
  regex: string,
  env: Env,
  highest = false,
): Promise<string> {
  return (await fetchTextMetadata(url, regex, env, highest)).version;
}

/**
 * 同步单个软件
 *
 * 流程：
 *   1. type=static → 跳过，返回 skipped
 *   2. type=github-releases → 调用 GitHub API
 *   3. type=json-api → 调用 JSON API
 *   4. 用新版本号替换 platformUrls 模板变量
 *   5. 更新 entry.version / platformUrls / originalUrl / lastSyncedAt
 */
async function syncOne(entry: SoftwareEntry, env: Env): Promise<SyncResult> {
  const sync: VersionSync | undefined = entry.versionSync;
  if (!sync || sync.type === 'static') {
    return { id: entry.id, ok: true, skipped: true } as SyncResult & { skipped: true };
  }

  const oldVersion = entry.version;
  try {
    let newVersion: string;
    let releaseDate: string | undefined;
    let assetUrls: Partial<Record<Platform, string>> | undefined;
    let checksums: Partial<Record<'windows' | 'macos' | 'linux', string>> | undefined;
    let versionJson: unknown;

    if (sync.type === 'github-releases' && sync.repo) {
      const result = await fetchGitHubLatest(
        sync.repo,
        env,
        sync.assetMatch,
        sync.checksumMatch,
        sync.releaseTagExtract,
        sync.versionRegex,
      );
      newVersion = normalizeVersion(result.version);
      releaseDate = result.releaseDate;
      assetUrls = result.assetUrls;
      checksums = result.checksums;
    } else if (sync.type === 'github-tags' && sync.repo && sync.tagRegex) {
      const metadata = await fetchGitHubLatestTag(sync.repo, sync.tagRegex, env);
      newVersion = normalizeVersion(metadata.version);
      releaseDate = metadata.releaseDate;
    } else if (sync.type === 'json-api' && sync.url && sync.jsonPath?.version) {
      const metadata = await fetchJsonApiMetadata(
        sync.url,
        sync.jsonPath.version,
        env,
        sync.pick,
        sync.releaseDatePath,
        { versionJoin: sync.versionJoin, platformPicks: sync.platformPick, onJson: (data) => { versionJson = data; } },
      );
      newVersion = normalizeVersion(metadata.version);
      releaseDate = metadata.releaseDate;
      assetUrls = metadata.assetUrls;
    } else if (sync.type === 'html-assets' && sync.url) {
      const metadata = await fetchHtmlAssetMetadata(sync, env);
      newVersion = normalizeVersion(metadata.version);
      releaseDate = metadata.releaseDate;
      assetUrls = metadata.assetUrls;
    } else if (sync.type === 'redirect' && sync.url && sync.versionRegex) {
      const metadata = await fetchRedirectMetadata(sync.url, sync.versionRegex, env);
      newVersion = normalizeVersion(metadata.version);
      releaseDate = metadata.releaseDate;
    } else if (sync.type === 'text' && sync.url && sync.regex) {
      const metadata = await fetchTextMetadata(
        sync.url,
        sync.regex,
        env,
        sync.highest,
        sync.releaseDateRegex,
        sync.userAgent,
      );
      newVersion = normalizeVersion(metadata.version);
      releaseDate = metadata.releaseDate;
    } else {
      throw new Error(`Invalid versionSync config for ${entry.id}`);
    }

    // 对明确的数值版本（如 1.2.3）拒绝上游意外回报旧版本，避免目录发生降级。
    // 带发行渠道/构建后缀的版本不在此处猜测顺序，交由来源与人工目录约定处理。
    const normalizedNewVersion = normalizeVersion(newVersion);
    const normalizedOldVersion = normalizeVersion(oldVersion);
    const plainNumericVersion = /^\d+(?:\.\d+){0,5}$/;
    let rollbackNote: string | undefined;
    if (
      plainNumericVersion.test(normalizedNewVersion)
      && plainNumericVersion.test(normalizedOldVersion)
      && comparePlainNumericVersions(normalizedNewVersion, normalizedOldVersion) < 0
    ) {
      const message = `上游版本回退 ${oldVersion} → ${newVersion}`;
      // 个别条目（如 Chrome for Testing）上游会短暂把更高版本当成 Stable 发布再修正，
      // 默认保护会让它永久卡在错误版本；这类条目显式允许回退，但必须留下告警。
      if (!sync.allowRollback) {
        throw new Error(`Refusing version rollback: ${oldVersion} -> ${newVersion}`);
      }
      rollbackNote = `${message}（条目已允许回退）`;
      console.warn(`[sync] ${entry.id} ${rollbackNote}`);
    }

    // 校验和解析（与版本获取解耦，失败不影响版本同步）
    if (!checksums) {
      try {
        if (sync.checksumMatch) {
          // 已在 GitHub fetcher 内处理
        } else if (sync.checksum) {
          checksums = await fetchChecksumsFromText(
            sync.checksum.url,
            sync.checksum.fileMatch ?? {},
            newVersion,
            env,
          );
        } else if (sync.checksumJson && sync.url) {
          checksums = versionJson !== undefined
            ? parseChecksumsFromJson(versionJson, sync.checksumJson)
            : await fetchChecksumsFromJson(sync.url, sync.checksumJson, env);
        } else if (sync.checksumSidecar) {
          checksums = await fetchSidecarChecksums(entry.platformUrls ?? {}, newVersion, env);
        }
      } catch {
        // 校验和拉取失败：保持原值不写入新值，避免误标
        checksums = undefined;
      }
    }

    // 版本号归一化：保留原始 tag（可能含 v 前缀），但在 URL 模板中按需替换
    // 对于 id 含版本号的软件（如 python-3.14.6），不更新 id（保持稳定）
    entry.version = newVersion;
    if (releaseDate) {
      entry.releaseDate = releaseDate;
    } else if (newVersion !== oldVersion) {
      // 不把上一版本的发布日期错误显示在新版本上。
      delete entry.releaseDate;
    }

    // 解析各平台下载 URL：
    //   1. assetUrls[plat]（assetMatch 命中的精确文件，优先级最高）
    //   2. platformUrls[plat] 模板 + 新版本号变量替换
    // 注意：即使 entry.platformUrls 缺失，只要 assetMatch 命中也会填充。
    //
    // 探测兜底（只针对「模板拼出来、且链接确实变化」的链接）：
    //   - assetMatch 命中的地址来自 GitHub 最新 release 的精确文件名，必然存在，无需探测；
    //   - 模板拼接的新链接与旧链接相同时（版本未变、或模板不含 {version}），
    //     探测结果与上次一致，直接复用，跳过网络探测（每日同步多数软件版本未变，
    //     可省下绝大多数探测请求与耗时）；
    //   - 仅当链接变化时才探测可达性，确认 404 时回退到「用旧版本号解析出的旧链接」；
    //   - 探测无法判定（unknown，如 CDN 拒绝 HEAD/超时）时按原样写入新链接，绝不阻断同步。
    const oldUrls: PlatformUrls = {};
    // 优先使用同步器留存/本地目录提供的原始模板；历史快照只有具体地址时退化为旧地址。
    const templates: PlatformUrls = { ...(entry.urlTemplates ?? {}) };
    for (const plat of ['windows', 'macos', 'linux'] as const) {
      const tpl = templates[plat] ?? entry.platformUrls?.[plat];
      if (!tpl) continue;
      if (tpl.includes('{') && !templates[plat]) templates[plat] = tpl;
      // 旧链接用「旧版本号」解析，保证回退到的是曾经可用的具体地址（而非含 {version} 的模板）
      oldUrls[plat] = replaceVars(tpl, oldVersion);
    }

    const resolved: PlatformUrls = { ...(entry.platformUrls ?? {}) };
    /** 本条目同步中发现的「链接可疑」信息：不阻断同步，随结果写入健康度供排查 */
    const warnings: string[] = [];
    // catalog.size 是单一通用估算值；仅当所有平台共用同一下载产物时才可与探测值比较。
    // Windows/macOS/Linux 安装包通常大小不同，用一个值逐个平台比较会制造误报。
    const comparableExpectedSize = new Set(
      Object.values(templates).filter((url): url is string => Boolean(url)),
    ).size <= 1
      ? entry.size
      : undefined;
    await Promise.all(
      (['windows', 'macos', 'linux'] as const).map(async (plat) => {
        const fromAsset = assetUrls?.[plat];
        if (fromAsset) {
          resolved[plat] = fromAsset;
          return;
        }
        const tpl = templates[plat] ?? entry.platformUrls?.[plat];
        if (!tpl) return;
        const candidate = replaceVars(tpl, newVersion);
        // 运行时解析条目（如 GPU-Z）：catalog 中的模板只是占位，真实地址由
        // downloadResolver 在下载时换取，模板本身必然 404，不能据此回退旧链接。
        if (entry.downloadResolver) {
          resolved[plat] = candidate;
          return;
        }
        // 版本一致性：链接中的版本号与目录版本对不上时，优先回退到上一版链接并记录告警。
        // 放在「链接未变化」短路之前，才能发现「模板已退化为具体旧地址」导致的静默陈旧链接。
        if (!urlVersionMatches(candidate, newVersion)) {
          const fallback = oldUrls[plat];
          resolved[plat] = fallback ?? candidate;
          const msg = `${plat}: 链接版本与目录版本 ${newVersion} 不一致${fallback && fallback !== candidate ? '，已回退旧链接' : ''}`;
          warnings.push(msg);
          console.warn(`[sync] ${entry.id} ${msg}: ${candidate}`);
          return;
        }
        // 链接未变化（版本未变或模板无版本占位符）：无需探测，直接复用
        if (candidate === oldUrls[plat]) {
          resolved[plat] = candidate;
          return;
        }
        const probe = await probeUrlDetails(candidate, env);
        // 多平台独立安装包无逐平台预期大小时不比较；单产物仍保留异常大小告警。
        const sizeIssue = describeSizeMismatch(comparableExpectedSize, probe.size);
        if (sizeIssue) {
          const msg = `${plat}: ${sizeIssue}`;
          warnings.push(msg);
          console.warn(`[sync] ${entry.id} ${msg}: ${candidate}`);
        }
        resolved[plat] = probe.verdict === 'bad' && oldUrls[plat] ? oldUrls[plat] : candidate;
      }),
    );
    if (Object.keys(templates).length > 0) {
      entry.urlTemplates = templates;
    }
    if (Object.keys(resolved).length > 0) {
      entry.platformUrls = resolved;
      // 向后兼容：originalUrl 同步为 windows 平台 URL
      if (resolved.windows) {
        entry.originalUrl = resolved.windows;
      }
    }

    // SHA256 校验和：
    //   - 若从官方校验和文件解析到结果，按平台写入 checksums
    //   - 版本号变更后旧哈希必然失效：整体替换，未解析到新值的平台一律清空，
    //     否则会沿用上一版本的旧哈希，导致客户端完整性校验必然失败；
    //   - 版本未变时合并，且「本次没抓到」不清空旧值：同一版本的哈希不会变，
    //     临时拉取失败不该让已校验条目退回未校验（此前这里会整字段删除）。
    if (checksums && Object.keys(checksums).length > 0) {
      entry.checksums = newVersion !== oldVersion
        ? { ...checksums }
        : { ...(entry.checksums ?? {}), ...checksums };
    } else if (newVersion !== oldVersion) {
      delete entry.checksums;
    }
    // 向后兼容：sha256 等价于 windows 平台的校验和（无则清空）
    entry.sha256 = entry.checksums?.windows ?? '';

    entry.lastSyncedAt = new Date().toISOString();
    const warningParts = rollbackNote ? [rollbackNote, ...warnings] : warnings;
    return {
      id: entry.id,
      ok: true,
      oldVersion,
      newVersion,
      warning: warningParts.length > 0 ? warningParts.join('; ').slice(0, 300) : undefined,
    };
  } catch (e) {
    return {
      id: entry.id,
      ok: false,
      oldVersion,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * 同步目录的内存缓存（按 KV 绑定对象分键，isolate 内复用）。
 *
 * 用 KV 绑定而非 env 作为 WeakMap 键：Worker 的 env 对象可能按请求重建，
 * 但同一 isolate 内的绑定实例通常稳定，这样即使 env 重建也能命中缓存。
 */
// 5 分钟：快照只在 cron 批次中更新（15 分钟一轮），更长的 isolate 级缓存
// 可把「每次请求读一次同步快照」降为「每个 isolate 每 5 分钟一次」，
// 显著减少重复快照读取；迟滞上限与目录接口 5 分钟边缘缓存一致。
const SYNCED_MEMORY_TTL_MS = 5 * 60_000;
const syncedCatalogMemory = new WeakMap<object, { at: number; data: SoftwareEntry[] }>();

function syncedCacheKey(env: Env): object | null {
  const kv = env.CATALOG_CACHE as unknown;
  return kv && typeof kv === 'object' ? (kv as object) : null;
}

/** 同步写回快照后立即失效本 isolate 的缓存，保证随后的请求读到新目录。 */
function forgetSyncedCatalogCache(env: Env): void {
  const key = syncedCacheKey(env);
  if (key) syncedCatalogMemory.delete(key);
}

interface DoCatalogSnapshot {
  initialized: boolean;
  entries: Array<{ entry: SoftwareEntry; committedAt: number }>;
}

function mergeSyncedCatalog(
  localCatalog: SoftwareEntry[],
  syncedEntries: SoftwareEntry[],
): SoftwareEntry[] {
  const syncedById = new Map(syncedEntries.map((entry) => [entry.id, entry]));
  return localCatalog.map((entry) => {
    const synced = syncedById.get(entry.id);
    if (!synced) return entry;
    const merged: SoftwareEntry = { ...entry };
    if (entry.platformUrls && Object.values(entry.platformUrls).some((value) => value?.includes('{'))) {
      merged.urlTemplates = { ...entry.platformUrls };
    }
    const target = merged as unknown as Record<string, unknown>;
    const source = synced as unknown as Record<string, unknown>;
    for (const key of SYNCED_FIELDS) {
      if (key in source) target[key] = source[key];
      else delete target[key];
    }
    return merged;
  });
}

async function readKvSyncedCatalog(env: Env, localCatalog: SoftwareEntry[]): Promise<SoftwareEntry[]> {
  const cached = await env.CATALOG_CACHE.get<SoftwareEntry[]>(SYNCED_CATALOG_KEY, 'json');
  if (!cached || !Array.isArray(cached) || cached.length === 0) return localCatalog;
  return mergeSyncedCatalog(localCatalog, cached);
}

/**
 * 严格读取同步后的目录。
 *
 * 生产环境优先从 SYNC_STORE 读取按条目保存的逻辑快照；首次读取会把旧 KV 快照
 * 或本地目录一次性导入 DO。DO 不可用时只读路径降级到 KV，写路径失败关闭，
 * 避免重新引入并发整份覆盖。
 */
async function getSyncedCatalogStrict(
  env: Env,
  localCatalog: SoftwareEntry[],
  allowKvFallback = true,
): Promise<SoftwareEntry[]> {
  const cacheKey = syncedCacheKey(env);
  const memo = allowKvFallback && cacheKey ? syncedCatalogMemory.get(cacheKey) : undefined;
  if (memo && Date.now() - memo.at < SYNCED_MEMORY_TTL_MS) return memo.data;

  let mergedCatalog: SoftwareEntry[];
  if (env.SYNC_STORE) {
    try {
      const snapshot = await syncStoreRequest<DoCatalogSnapshot>(env, '/catalog');
      if (snapshot.initialized) {
        mergedCatalog = mergeSyncedCatalog(
          localCatalog,
          snapshot.entries.map((item) => item.entry).filter((entry) => entry && typeof entry.id === 'string'),
        );
      } else {
        mergedCatalog = await readKvSyncedCatalog(env, localCatalog);
        await syncStoreRequest(env, '/catalog/import', 'POST', { entries: mergedCatalog });
      }
    } catch (error) {
      if (!allowKvFallback) throw error;
      console.warn(
        '[catalog] sync store catalog unavailable; falling back to KV',
        error instanceof Error ? error.message : String(error),
      );
      mergedCatalog = await readKvSyncedCatalog(env, localCatalog);
    }
  } else {
    mergedCatalog = await readKvSyncedCatalog(env, localCatalog);
  }

  if (cacheKey) syncedCatalogMemory.set(cacheKey, { at: Date.now(), data: mergedCatalog });
  return mergedCatalog;
}

function buildCatalogUpdates(
  baseCatalog: SoftwareEntry[],
  workCatalog: SoftwareEntry[],
  results: SyncResult[],
): SyncCatalogUpdate[] {
  const baseById = new Map(baseCatalog.map((entry) => [entry.id, entry]));
  const workById = new Map(workCatalog.map((entry) => [entry.id, entry]));
  return results.flatMap((result) => {
    if (!result.ok || 'skipped' in result) return [];
    const entry = workById.get(result.id);
    if (!entry) return [];
    return [{
      id: result.id,
      entry,
      baseLastSyncedAt: baseById.get(result.id)?.lastSyncedAt ?? null,
    }];
  });
}

async function writeKvCatalogSnapshot(env: Env, catalog: SoftwareEntry[]): Promise<void> {
  await env.CATALOG_CACHE.put(SYNCED_CATALOG_KEY, JSON.stringify(catalog), {
    expirationTtl: SYNCED_CATALOG_TTL,
  });
  forgetSyncedCatalogCache(env);
}

/** 只读 API 使用：KV 快照损坏或暂不可用时回退打包目录，避免整站目录接口 500。 */
export async function getSyncedCatalog(env: Env, localCatalog: SoftwareEntry[]): Promise<SoftwareEntry[]> {
  try {
    return await getSyncedCatalogStrict(env, localCatalog);
  } catch (error) {
    console.warn(
      '[catalog] synced snapshot unavailable; serving local catalog',
      error instanceof Error ? error.message : String(error),
    );
    return localCatalog;
  }
}

/** 单条目读取：DO 已初始化时只取一个 key，避免下载/详情/版本接口反序列化整份目录。 */
export async function getSyncedSoftware(
  env: Env,
  localCatalog: SoftwareEntry[],
  id: string,
): Promise<SoftwareEntry | undefined> {
  const local = localCatalog.find((entry) => entry.id === id)
    ?? localCatalog.find((entry) => softwareSlug(entry.id) === id);
  if (!local) return undefined;
  if (!env.SYNC_STORE) {
    const full = await getSyncedCatalog(env, localCatalog);
    return full.find((entry) => entry.id === local.id);
  }
  try {
    const snapshot = await syncStoreRequest<{
      initialized: boolean;
      entry: { entry: SoftwareEntry; committedAt: number } | null;
    }>(env, `/catalog/${encodeURIComponent(local.id)}`);
    if (snapshot.initialized) {
      return snapshot.entry ? mergeSyncedCatalog([local], [snapshot.entry.entry])[0] : local;
    }
    const full = await getSyncedCatalogStrict(env, localCatalog, false);
    return full.find((entry) => entry.id === local.id) ?? local;
  } catch {
    const full = await getSyncedCatalog(env, localCatalog);
    return full.find((entry) => entry.id === local.id);
  }
}

/**
 * 批量同步所有可同步软件
 *
 * 用于 /api/sync 路由与 cron 触发器。
 * 以固定并发度 5 的工作池推进（限制 GitHub API 速率），无批次屏障。
 *
 * @param localCatalog 本地 catalog 作为基准
 * @param env Worker 环境
 * @returns 同步结果 + 更新后的 catalog
 */
export async function syncAll(
  localCatalog: SoftwareEntry[],
  env: Env,
): Promise<{ result: SyncBatchResult; catalog: SoftwareEntry[]; committed: boolean }> {
  // 以最近一次成功快照为底，保证单条同步失败时保留已知可用版本/链接。
  // 快照读取失败时仍可从打包目录继续尝试同步，但绝不提交不完整快照，避免覆盖未知的 last-known-good 数据。
  let baseCatalog = localCatalog;
  let canPersistSnapshot = true;
  try {
    baseCatalog = await getSyncedCatalogStrict(env, localCatalog, false);
  } catch (e) {
    canPersistSnapshot = false;
    console.error(
      '[sync] failed to read existing catalog snapshot; skipping snapshot write',
      e instanceof Error ? e.message : String(e),
    );
  }
  const workCatalog: SoftwareEntry[] = JSON.parse(JSON.stringify(baseCatalog));

  const results: SyncResult[] = [];
  // 固定并发度的工作池：始终维持 CONCURRENCY 个在途同步，某个完成后立即补位。
  // 相比「每批 5 个、批间串行」的批次屏障，单条慢同步不再拖住整批，
  // 总耗时取决于最慢的少数条目，而非「每批最慢者之和」。
  const CONCURRENCY = 5;
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < workCatalog.length) {
      // cursor 的自增在 await 之前同步完成，工作池内不会重复取到同一条
      const entry = workCatalog[cursor++];
      const r = await syncOne(entry, env);
      // skipped 字段未在 SyncResult 类型中声明，这里通过 in 判断
      if (!('skipped' in r)) {
        results.push(r);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, workCatalog.length) }, () => worker()),
  );

  const success = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  const skipped = workCatalog.length - results.length;

  const batchResult: SyncBatchResult = {
    syncedAt: new Date().toISOString(),
    success,
    failed,
    skipped,
    results,
  };

  const catalogUpdates = canPersistSnapshot ? buildCatalogUpdates(baseCatalog, workCatalog, results) : [];
  let committed = false;
  if (env.SYNC_STORE) {
    try {
      await commitSyncFailures(env, { syncedAt: batchResult.syncedAt, results }, catalogUpdates);
      committed = true;
    } catch (error) {
      console.error('[sync] atomic catalog/state commit failed:', error instanceof Error ? error.message : String(error));
    }
  } else {
    let snapshotOk = true;
    if (canPersistSnapshot) {
      try {
        await writeKvCatalogSnapshot(env, workCatalog);
      } catch {
        snapshotOk = false;
      }
    }
    try {
      await commitSyncFailures(env, { syncedAt: batchResult.syncedAt, results });
      committed = snapshotOk;
    } catch {
      // ignore
    }
  }

  return { result: batchResult, catalog: workCatalog, committed };
}

/** 分批同步结果：含本批同步结果与下一批游标 */
export interface SyncBatchPage {
  /** 本批同步结果 */
  result: SyncBatchResult;
  /** 下一批在可同步列表中的起始下标 */
  cursor: number;
  /** 可自动同步条目总数 */
  total: number;
  /** 本批是否为循环末尾（下一批回到 0，即刚完成一轮完整覆盖） */
  cycleCompleted: boolean;
  /** 目录补丁与同步状态是否已成功提交；失败时不得发布更新事件 */
  committed: boolean;
}

/**
 * 分批同步（供 cron 定时任务调用）
 *
 * 单次只同步「可自动同步条目」列表中的一小批（默认 10 条），并用 KV 游标
 * 记录下一批起点，长期轮转即可覆盖全部条目。这样每次调用发出的子请求数
 * 远低于 Cloudflare 单次调用的上限，避免一次性同步全部条目时「处理到中途
 * 后剩余条目全部失败」的故障。
 *
 * 与 syncAll 一致：以最近成功快照为底合并，失败条目保留 last-known-good；
 * 成功条目补丁与游标/健康状态在 DO 内原子提交，快照读取失败时不提交目录补丁。
 */
export async function syncBatch(
  localCatalog: SoftwareEntry[],
  env: Env,
  batchSize = DEFAULT_SYNC_BATCH,
): Promise<SyncBatchPage> {
  // 可自动同步条目的下标（按本地目录顺序，跨调用稳定不变）
  const autoIndices: number[] = [];
  for (let i = 0; i < localCatalog.length; i++) {
    const vs = localCatalog[i].versionSync;
    if (vs && vs.type !== 'static') autoIndices.push(i);
  }
  const total = autoIndices.length;

  // 同步状态与最近成功快照互不依赖，并行读取，省掉一次跨服务往返。
  // 快照读取失败时不提交目录补丁（保留 last-known-good），但本批同步继续执行。
  let canPersistSnapshot = true;
  const snapshotPromise = getSyncedCatalogStrict(env, localCatalog, false).catch((e: unknown) => {
    canPersistSnapshot = false;
    console.error(
      '[sync] failed to read existing catalog snapshot; skipping snapshot write',
      e instanceof Error ? e.message : String(e),
    );
    return localCatalog;
  });
  const [state, baseCatalog] = await Promise.all([getSyncState(env), snapshotPromise]);

  // 游标非法或越界时从 0 开始，不阻断同步
  let cursor = 0;
  if (Number.isFinite(state.cursor) && state.cursor >= 0 && state.cursor < total) {
    cursor = Math.floor(state.cursor);
  }
  const workCatalog: SoftwareEntry[] = JSON.parse(JSON.stringify(baseCatalog));

  // 已到期的失败条目优先重试，但必须为常规游标扫描保留名额，避免重试占满批次后游标停滞。
  const retries = state.retries;
  const indexById = new Map(autoIndices.map((index) => [localCatalog[index].id, index]));
  const now = Date.now();
  const remaining = Math.max(0, total - cursor);
  const retryBudget = remaining > 0 ? Math.max(0, batchSize - 1) : batchSize;
  const retryPicks = Object.entries(retries)
    .filter(([, retry]) => Date.parse(retry.nextRetryAt) <= now)
    .sort((a, b) => Date.parse(a[1].nextRetryAt) - Date.parse(b[1].nextRetryAt))
    .map(([id]) => indexById.get(id))
    .filter((index): index is number => index !== undefined)
    .slice(0, Math.min(batchSize, retryBudget));
  const picked = new Set(retryPicks);
  const picks: number[] = [...retryPicks];
  let cursorScanned = 0;
  for (let k = 0; picks.length < batchSize && k < remaining; k++) {
    const index = autoIndices[cursor + k];
    cursorScanned++;
    if (!picked.has(index)) {
      picked.add(index);
      picks.push(index);
    }
  }
  const count = cursorScanned;

  const results: SyncResult[] = [];
  // 批内仍用小并发度的工作池，缩短单批耗时（总子请求数由批大小而非并发度决定）
  const CONCURRENCY = 5;
  let p = 0;
  const worker = async (): Promise<void> => {
    while (p < picks.length) {
      const idx = picks[p++];
      const r = await syncOne(workCatalog[idx], env);
      if (!('skipped' in r)) results.push(r);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, picks.length) }, () => worker()),
  );

  const success = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;

  const batchResult: SyncBatchResult = {
    syncedAt: new Date().toISOString(),
    success,
    failed,
    skipped: 0,
    results,
  };

  // 到达末尾则下一轮从头开始，并标记「已完成一轮完整覆盖」
  const nextCursor = total > 0 && cursor + count < total ? cursor + count : 0;
  const cycleCompleted = total > 0 && nextCursor === 0;

  // 快照只在版本或下载链接变化时更新，其余情况每小时刷新一次校验时间。
  const changedEntries = results.some((result) => {
    if (!result.ok) return false;
    if (result.newVersion !== result.oldVersion) return true;
    const index = indexById.get(result.id);
    if (index === undefined) return false;
    return JSON.stringify(baseCatalog[index]?.platformUrls ?? null)
      !== JSON.stringify(workCatalog[index]?.platformUrls ?? null);
  });
  const hourlyRefresh = Math.floor(Date.now() / 600_000) % 6 === 0;
  const shouldPersistCatalog = canPersistSnapshot && success > 0 && (changedEntries || hourlyRefresh);
  const catalogUpdates = shouldPersistCatalog
    ? buildCatalogUpdates(baseCatalog, workCatalog, results)
    : [];
  const commit: SyncBatchCommit = {
    nextCursor,
    syncedAt: batchResult.syncedAt,
    cycleCompleted,
    success,
    failed,
    results,
  };

  let committed = false;
  if (env.SYNC_STORE) {
    try {
      await commitSyncBatch(env, commit, catalogUpdates);
      committed = true;
    } catch (error) {
      console.error('[sync] atomic catalog/state commit failed:', error instanceof Error ? error.message : String(error));
    }
  } else {
    let snapshotOk = true;
    if (shouldPersistCatalog) {
      try {
        await writeKvCatalogSnapshot(env, workCatalog);
      } catch {
        snapshotOk = false;
      }
    }
    try {
      await commitSyncBatch(env, commit);
      committed = snapshotOk;
    } catch {
      // ignore
    }
  }

  return { result: batchResult, cursor: nextCursor, total, cycleCompleted, committed };
}

/** 同步单个软件并原子更新目录快照与失败状态（用于 /api/sync/:id） */
export async function syncSingle(
  softwareId: string,
  localCatalog: SoftwareEntry[],
  env: Env,
): Promise<{ result: SyncResult; catalog: SoftwareEntry[]; committed: boolean } | null> {
  // 与全量同步一致：合并最近成功快照和最新本地目录，兼容缓存中尚未出现的新条目。
  // 快照读取失败时继续尝试本地条目，但不提交可能不完整的目录补丁。
  let baseCatalog = localCatalog;
  let canPersistSnapshot = true;
  try {
    baseCatalog = await getSyncedCatalogStrict(env, localCatalog, false);
  } catch (e) {
    canPersistSnapshot = false;
    console.error(
      '[sync] failed to read existing catalog snapshot; skipping snapshot write',
      e instanceof Error ? e.message : String(e),
    );
  }
  const workCatalog: SoftwareEntry[] = JSON.parse(JSON.stringify(baseCatalog));

  const idx = workCatalog.findIndex((e) => e.id === softwareId);
  if (idx === -1) return null;

  const result = await syncOne(workCatalog[idx], env);

  let committed = false;
  if (!('skipped' in result)) {
    const catalogUpdates = result.ok && canPersistSnapshot
      ? buildCatalogUpdates(baseCatalog, workCatalog, [result])
      : [];
    if (env.SYNC_STORE) {
      try {
        await commitSyncFailures(env, { syncedAt: new Date().toISOString(), results: [result] }, catalogUpdates);
        committed = true;
      } catch (error) {
        console.error('[sync] atomic catalog/state commit failed:', error instanceof Error ? error.message : String(error));
      }
    } else {
      let snapshotOk = true;
      if (result.ok && canPersistSnapshot) {
        try {
          await writeKvCatalogSnapshot(env, workCatalog);
        } catch {
          snapshotOk = false;
        }
      }
      try {
        await commitSyncFailures(env, { syncedAt: new Date().toISOString(), results: [result] });
        committed = snapshotOk;
      } catch {
        // ignore
      }
    }
  }

  return { result, catalog: workCatalog, committed };
}
