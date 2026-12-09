/**
 * API 请求封装
 *
 * 后端运行在 Cloudflare Workers，提供以下接口：
 *   GET /api/catalog            获取软件目录（支持 ?category= / ?q= 过滤）
 *   GET /api/catalog/:id        获取单个软件详情
 *   GET /api/mirror-test        获取可测镜像清单
 *   GET /download/:softwareId   流式代理下载（直接用作下载链接）
 */
import type { SoftwareEntry } from './types';
import { DEFAULT_POW_DIFFICULTY } from '../../shared/pow';
import { getDeviceId, solveReportPow } from './pow';

/** 后端 API 基础地址，可通过环境变量 VITE_API_BASE 覆盖 */
const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8787';

/** 请求超时时间（毫秒），避免网络不通时页面卡死 */
const REQUEST_TIMEOUT_MS = 8000;

/** 自定义错误类型，携带状态码与后端错误信息 */
export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = 'request_failed') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** 单个 API 响应最大体积；正常目录/状态响应远小于此值，坏代理响应不会无限占用内存。 */
const MAX_API_RESPONSE_BYTES = 2 * 1024 * 1024;

interface ApiResponseSnapshot {
  ok: boolean;
  status: number;
  statusText: string;
  body: string;
}

/** 进行中的请求缓存，用于去重（同一时间只发一个相同请求） */
const inflightRequests = new Map<string, Promise<ApiResponseSnapshot>>();

/** 在 fetch 超时计时器仍有效时完整读取响应体，防止只收到响应头后正文永久挂起。 */
async function readResponseBody(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_API_RESPONSE_BYTES) {
        void reader.cancel().catch(() => {});
        throw new ApiError('后端响应超过安全大小限制。', response.status, 'response_too_large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * 带超时的 fetch 封装（含请求去重）。
 * 超时后抛出 ApiError(code='timeout')，避免页面无限等待。
 * 同一 URL 的并发请求自动合并为一个。
 */
async function fetchWithTimeout(url: string, init?: RequestInit): Promise<ApiResponseSnapshot> {
  const externalSignal = init?.signal ?? undefined;
  if (externalSignal?.aborted) {
    throw new ApiError('请求已取消。', 0, 'aborted');
  }

  // 带取消信号的请求不共享去重结果，避免一个调用方取消后影响其他调用方。
  const isGet = !init?.method || init.method === 'GET';
  const cacheKey = isGet && !externalSignal ? url : '';

  if (cacheKey && inflightRequests.has(cacheKey)) {
    return inflightRequests.get(cacheKey)!;
  }

  const controller = new AbortController();
  const abortFromExternal = () => controller.abort();
  externalSignal?.addEventListener('abort', abortFromExternal, { once: true });
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const headers = new Headers(init?.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  const promise = (async (): Promise<ApiResponseSnapshot> => {
    const response = await fetch(url, {
      ...init,
      headers,
      // 不强制 no-store：后端已按接口返回 Cache-Control（目录 5 分钟、统计 60 秒等），
      // 强制 no-store 会让每次页面切换都穿透到 Worker，白白消耗每日请求额度。
      signal: controller.signal,
    });
    const body = await readResponseBody(response);
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      body,
    };
  })().finally(() => {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', abortFromExternal);
    if (cacheKey) inflightRequests.delete(cacheKey);
  });

  if (cacheKey) {
    inflightRequests.set(cacheKey, promise);
  }

  try {
    return await promise;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (externalSignal?.aborted) {
      throw new ApiError('请求已取消。', 0, 'aborted');
    }
    if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) {
      throw new ApiError(
        `请求超时（${REQUEST_TIMEOUT_MS / 1000}s），后端服务可能不可达。`,
        0,
        'timeout',
      );
    }
    // 网络层错误（后端未启动 / 跨域被拦截等）
    throw new ApiError(
      `无法连接到后端服务 (${API_BASE})，请确认服务已启动。`,
      0,
      'network_error',
    );
  }
}

/**
 * 把 HTTP 状态码翻译成用户能看懂的提示。
 *
 * 直接展示 `500 Internal Server Error` 这类协议文案，普通用户只会觉得「坏了」，
 * 却不知道该等一下还是该重试；服务端返回了可读 message 时仍以服务端为准
 * （它更具体，例如「软件不存在: python-x」）。
 */
function friendlyHttpMessage(status: number, statusText: string): string {
  if (status >= 500) return `服务器暂时不可用（${status}），请稍后重试。`;
  if (status === 404) return '请求的内容不存在或已下线。';
  if (status === 403) return '没有权限访问该内容。';
  if (status === 429) return '请求过于频繁，请稍后重试。';
  if (status >= 400) return `请求无法完成（${status} ${statusText}）。`;
  return `请求失败：${status} ${statusText}`;
}

/** 统一的 JSON 请求方法，处理错误与解析 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: ApiResponseSnapshot;
  try {
    response = await fetchWithTimeout(`${API_BASE}${path}`, init);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(
      `无法连接到后端服务 (${API_BASE})，请确认服务已启动。`,
      0,
      'network_error',
    );
  }

  const parseBody = (): unknown => {
    try {
      return JSON.parse(response.body);
    } catch {
      return undefined;
    }
  };

  if (!response.ok) {
    let code = `http_${response.status}`;
    let message = friendlyHttpMessage(response.status, response.statusText);
    const body = parseBody();
    if (body && typeof body === 'object') {
      const detail = body as { message?: unknown; error?: unknown };
      // 服务端给了具体文案就用服务端的，否则保留按状态码生成的友好提示
      if (typeof detail.message === 'string' && detail.message.trim()) message = detail.message;
      if (typeof detail.error === 'string') code = detail.error;
    }
    throw new ApiError(message, response.status, code);
  }

  const body = parseBody();
  if (body === undefined || body === null) {
    throw new ApiError(
      '后端返回了无效或空的 JSON 响应，请稍后重试。',
      response.status,
      'invalid_response',
    );
  }
  return body as T;
}

/**
 * 获取软件目录，可按类别过滤或关键词搜索。
 * 后端支持 ?category=xxx 与 ?q=xxx，二者可组合。
 */
export async function getCatalog(params?: {
  category?: string;
  q?: string;
}): Promise<SoftwareEntry[]> {
  const query = new URLSearchParams();
  if (params?.category) query.set('category', params.category);
  if (params?.q && params.q.trim()) query.set('q', params.q.trim());
  const qs = query.toString();
  return request<SoftwareEntry[]>(`/api/catalog${qs ? `?${qs}` : ''}`);
}

/** 获取单个软件详情 */
const SOFTWARE_DETAIL_TTL_MS = 60_000;
const SOFTWARE_DETAIL_CACHE_MAX = 40;
const softwareDetailCache = new Map<string, { at: number; data: SoftwareEntry }>();

export function getCachedSoftwareById(id: string): SoftwareEntry | null {
  const cached = softwareDetailCache.get(id);
  if (!cached || Date.now() - cached.at >= SOFTWARE_DETAIL_TTL_MS) {
    if (cached) softwareDetailCache.delete(id);
    return null;
  }
  return cached.data;
}

export async function getSoftwareById(id: string): Promise<SoftwareEntry> {
  const cached = getCachedSoftwareById(id);
  if (cached) return cached;
  const data = await request<SoftwareEntry>(`/api/catalog/${encodeURIComponent(id)}`);
  softwareDetailCache.delete(id);
  softwareDetailCache.set(id, { at: Date.now(), data });
  if (softwareDetailCache.size > SOFTWARE_DETAIL_CACHE_MAX) {
    const oldest = softwareDetailCache.keys().next().value;
    if (oldest) softwareDetailCache.delete(oldest);
  }
  return data;
}

/** 悬停或键盘聚焦软件链接时预热详情数据，点击后无需等待网络。 */
export async function prefetchSoftwareById(id: string): Promise<void> {
  try {
    await getSoftwareById(id);
  } catch {
    // 预取失败不影响正常导航，详情页仍会自行请求并展示错误状态。
  }
}

/** AI 自然语言搜索的单条结果（与 /api/ai/search 对齐） */
export interface AiSearchItem {
  id: string;
  slug: string;
  name: string;
  version: string;
  category: string;
  description: string;
  platforms: string[];
  match: { score: number; reason: string };
}

/** AI 自然语言搜索的解析结果 */
export interface AiSearchResponse {
  apiVersion: number;
  query: string;
  interpreted: {
    keywords: string[];
    category: string | null;
    categorySource: 'explicit' | 'detected' | 'none';
    platform: string | null;
    intents: string[];
  };
  total: number;
  results: AiSearchItem[];
  suggestions: Array<{ id: string; slug: string; name: string; category: string }>;
}

/**
 * 自然语言搜索（AI 适配层）。
 *
 * 当本地关键词搜索无结果时作为兜底：服务端会把整句话拆成平台/类别/意图，
 * 并返回命中原因，适合“免费的视频剪辑软件 windows”这类非精确查询。
 */
export async function aiSearch(
  query: string,
  limit = 6,
  signal?: AbortSignal,
): Promise<AiSearchResponse> {
  const qs = new URLSearchParams({ q: query.trim(), limit: String(limit) });
  return request<AiSearchResponse>(`/api/ai/search?${qs.toString()}`, { signal });
}

/** 构造镜像下载链接，直接用于 <a href> 或 window.open */
export function getDownloadUrl(softwareId: string): string {
  return `${API_BASE}/download/${encodeURIComponent(softwareId)}`;
}

// ===== 统计相关 API =====

// 获取全局下载统计
// lastUpdated 在没有任何下载记录时为 null
export interface GlobalStats {
  totalDownloads: number;
  uniqueSoftware: number;
  lastUpdated: string | null;
}

/**
 * 全局统计的模块级缓存（60 秒）。
 *
 * 首页统计栏与页脚作者信息都会请求同一份数据，切换页面返回首页时也会重复挂载；
 * 统计本身是展示型数据、分钟级更新即可，缓存可避免每次挂载都打一次接口。
 */
let globalStatsCache: { at: number; data: GlobalStats } | null = null;
const GLOBAL_STATS_TTL_MS = 60_000;

export async function getGlobalStats(): Promise<GlobalStats> {
  if (globalStatsCache && Date.now() - globalStatsCache.at < GLOBAL_STATS_TTL_MS) {
    return globalStatsCache.data;
  }
  const data = await request<{ data: GlobalStats }>('/api/stats').then(r => r.data);
  globalStatsCache = { at: Date.now(), data };
  return data;
}

/** 下载排行条目 */
export interface RankedItem {
  id: string;
  name: string;
  downloads: number;
  lastDownloaded: string | null;
}

/** 获取下载量排行 Top 10（按下载次数降序） */
let topRankedCache: { at: number; data: RankedItem[] } | null = null;

export async function getTopRanked(): Promise<RankedItem[]> {
  if (topRankedCache && Date.now() - topRankedCache.at < GLOBAL_STATS_TTL_MS) {
    return topRankedCache.data;
  }
  const data = await request<{ data: RankedItem[] }>('/api/stats/top/ranked').then(r => r.data);
  topRankedCache = { at: Date.now(), data };
  return data;
}

/** 首屏聚合数据：一次请求拿到目录、统计与排行 */
export interface HomeBootstrap {
  catalog: SoftwareEntry[];
  stats: GlobalStats;
  topRanked: RankedItem[];
}

/** /api/home 的原始响应结构（stats / topRanked 各包一层 data） */
interface HomeBootstrapBody {
  catalog: SoftwareEntry[];
  stats: { data: GlobalStats };
  topRanked: { data: RankedItem[] };
}

declare global {
  interface Window {
    /** index.html 在解析阶段就发出的 /api/home 预取（可能不存在或为 null） */
    __homePrefetch?: Promise<HomeBootstrapBody | null>;
  }
}

/**
 * 首页首屏聚合请求。
 *
 * 合并前首页要依次打 /api/catalog、/api/stats、/api/stats/top/ranked 三个接口，
 * 其中后两个在服务端读的是同一份统计 KV。合并后一次请求拿全，首屏少两次
 * Worker 调用与一次重复 KV 读。
 *
 * 顺带把统计与排行写入模块缓存，页脚「作者的话」、状态栏后续调用
 * getGlobalStats / getTopRanked 时直接命中，不再产生网络请求。
 */
export async function getHomeBootstrap(): Promise<HomeBootstrap> {
  // 首页 HTML 里的预取（见 index.html）：主包执行完数据往往已到，
  // 省掉「挂载后才发请求」这一整个往返；失败或不存在时退回正常请求。
  const prefetched = typeof window === 'undefined' ? null : await window.__homePrefetch?.catch(() => null) ?? null;
  const body: HomeBootstrapBody = prefetched && Array.isArray(prefetched.catalog) && prefetched.catalog.length > 0
    ? prefetched
    : await request<HomeBootstrapBody>('/api/home');
  const stats = body.stats.data;
  const topRanked = body.topRanked.data;
  globalStatsCache = { at: Date.now(), data: stats };
  topRankedCache = { at: Date.now(), data: topRanked };
  return { catalog: body.catalog, stats, topRanked };
}

// ===== 镜像延迟测试 =====

/** 可测镜像目标（按包管理器分组） */
export interface MirrorTarget {
  manager: string;
  displayName: string;
  mirrors: { name: string; url: string; provider?: string }[];
}

/**
 * 获取所有可测镜像清单（按包管理器分组）。
 *
 * 由后端从 guides.json 汇总，避免前端逐个请求各包管理器配置。
 */
export async function getMirrorTargets(): Promise<MirrorTarget[]> {
  return request<{ data: MirrorTarget[] }>('/api/mirror-test').then((r) => r.data);
}

/** 服务端出口视角的镜像 24 小时状态点。 */
export interface MirrorHealthPoint {
  t: string;
  ok: boolean;
  latency: number;
  status: number;
}

export interface MirrorHealthSummary {
  id: string;
  name: string;
  url: string;
  samples: MirrorHealthPoint[];
  availability: number | null;
  averageLatency: number | null;
  p95Latency: number | null;
  consecutiveFailures: number;
  sampleCount: number;
}

export interface MirrorHealthResponse {
  updatedAt: string | null;
  windowHours: 24 | 168;
  data: MirrorHealthSummary[];
}

/** 获取服务端定时采集的镜像历史摘要（默认 24 小时，可选 7 天）。 */
export async function getMirrorHealth(windowHours: 24 | 168 = 24): Promise<MirrorHealthResponse> {
  return request<MirrorHealthResponse>(windowHours === 168 ? '/api/mirror-health?hours=168' : '/api/mirror-health');
}

export type StatusLevel = 'operational' | 'degraded' | 'outage' | 'unknown';

export interface StatusSummaryResponse {
  generatedAt: string;
  overall: StatusLevel;
  impact: string;
  impactAreas: { api: StatusLevel; mirrors: StatusLevel; sync: StatusLevel; reports: StatusLevel };
  freshness: { mirrors: string | null; sync: string | null; reports: string | null };
  health: { ok: boolean; version: string; catalogCount: number };
  sync: {
    total: number;
    synced: number;
    autoSyncable: number;
    pending: number;
    stale: boolean;
    health: SyncHealthInfo | null;
    persistentFailures: SyncPersistentFailure[];
    retries: SyncRetryStatus[];
    /** 无机器可读版本源、需人工适配的条目数 */
    staticCount: number;
    /** 对应的软件 id，供维护者排查 */
    staticIds: string[];
  };
  mirrors: {
    updatedAt: string | null;
    windowHours: 24;
    reliability: 'high' | 'medium' | 'low' | 'unknown';
    sampleCount: number;
    normal: number;
    degraded: number;
    outage: number;
    /** 参与统计的镜像总数（compact 模式下 data 为空时仍可用） */
    total: number;
    data: MirrorHealthSummary[];
  };
  trend7d: {
    id: string;
    name: string;
    trend: { date: string; availability: number | null; samples: number }[];
  }[];
  reports: {
    threshold: number;
    active: { id: string; name: string; count: number; lastReported: string; unavailable: boolean }[];
    confirmed: number;
    observing: number;
  };
  /** 搜索推送状态（IndexNow），仅展示，不影响整体健康判定 */
  indexnow?: {
    lastAt: string;
    lastUrls: number;
    ok: boolean;
    pendingCount: number;
    totalRuns: number;
  };
  events: { at: string; type: string; level: StatusLevel; title: string; detail: string }[];
}

/**
 * 首页与状态页统一使用的状态快照，避免多个组件分别请求 health/sync/mirror/report。
 * compact 模式只返回汇总数字，用于首页这类不需要逐镜像样本与事件流的场景。
 */
/**
 * 状态摘要的请求去重与短缓存。
 *
 * 首页同时挂载了「同步异常提示条」和页面底部的「运行状态中心」，两者各自请求
 * 同一份 compact 摘要；此前浏览器缓存来不及生效（两个请求几乎同时发出），
 * 每次进首页会真的打两次 `/api/status-summary`。
 *
 * 这里做两件事：
 *   1. in-flight 合并——同一时刻只允许一个请求在途，后来的调用复用同一个 Promise；
 *   2. 30 秒结果缓存——与服务端 `max-age=30` 对齐，切回首页/重新挂载不再回源。
 *
 * `force` 供状态面板的「刷新」按钮绕过缓存。
 */
const STATUS_SUMMARY_TTL_MS = 30_000;
let statusSummaryCache: { key: string; at: number; data: StatusSummaryResponse } | null = null;
let statusSummaryInFlight: { key: string; promise: Promise<StatusSummaryResponse> } | null = null;

export async function getStatusSummary(
  options: { compact?: boolean; force?: boolean } = {},
): Promise<StatusSummaryResponse> {
  const path = options.compact ? '/api/status-summary?compact=1' : '/api/status-summary';
  const key = String(Boolean(options.compact));

  if (!options.force) {
    if (statusSummaryCache && statusSummaryCache.key === key
      && Date.now() - statusSummaryCache.at < STATUS_SUMMARY_TTL_MS) {
      return statusSummaryCache.data;
    }
    if (statusSummaryInFlight && statusSummaryInFlight.key === key) {
      return statusSummaryInFlight.promise;
    }
  }

  const promise = request<StatusSummaryResponse>(path)
    .then((data) => {
      statusSummaryCache = { key, at: Date.now(), data };
      return data;
    })
    .finally(() => {
      if (statusSummaryInFlight?.promise === promise) statusSummaryInFlight = null;
    });

  statusSummaryInFlight = { key, promise };
  return promise;
}

/**
 * 测试镜像延迟：向镜像 URL 发送 HEAD 请求，测量响应时间。
 *
 * 从「用户浏览器」发起，测量的是用户到镜像的真实网络延迟 —— 这是选择镜像源的
 * 正确依据（后端探测结果受 Cloudflare 出口影响，与用户实际体验无关）。
 * 使用 no-cors 模式避免跨域限制（实际只测量 TCP/TLS 握手 + 首字节时间）。
 * 返回延迟毫秒数，超时或失败返回 -1。
 *
 * 超时策略：**不使用 AbortController.abort()**。主动中止会让浏览器在控制台抛出
 * `net::ERR_ABORTED`，页面批量测速（数十个镜像）时会刷出大量看似「报错」的日志。
 * 这里改为「赛跑超时」：超时后仅停止等待并返回 -1，底层请求自行结束、结果被丢弃。
 *
 * 噪声治理：no-cors 返回的是不透明响应（opaque response），若拿到响应后不读取，
 * 浏览器会在随后回收该响应时把请求标记为 `net::ERR_ABORTED`，批量测速时同样会在
 * 控制台刷屏。因此这里在记录延迟后 **显式读掉响应体**，让请求以「正常完成」收尾。
 * 延迟在响应头到达时就已记录，读取响应体不会影响测量值。
 */
export async function testMirrorLatency(mirrorUrl: string, timeoutMs = 5000): Promise<number> {
  const start = performance.now();
  const TIMEOUT = Symbol('timeout');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof TIMEOUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMEOUT), timeoutMs);
  });
  const probe = fetch(mirrorUrl, {
    method: 'HEAD',
    mode: 'no-cors',
    cache: 'no-store',
  })
    .then(async (res) => {
      const latency = Math.round(performance.now() - start);
      try {
        // 读取（消费）不透明响应，避免请求被标记为 net::ERR_ABORTED
        await res.arrayBuffer();
      } catch {
        /* 不透明响应无内容可读，忽略 */
      }
      return latency;
    })
    .catch(() => -1);
  try {
    const result = await Promise.race([probe, timeout]);
    return result === TIMEOUT ? -1 : result;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 历史版本信息 */
export interface VersionInfo {
  version: string;
  date?: string;
  url: string;
  /** 各镜像站对应的下载 URL（按软件类型规则生成，无规则时为 undefined） */
  mirrorUrls?: {
    huawei?: string;
    nju?: string;
  };
}

/** 历史版本响应 */
export interface VersionsResponse {
  current: string;
  versions: VersionInfo[];
  fallback: boolean;
  homepage: string;
  /** 该条目在上游同步（cron）时写入的时间（ISO） */
  syncedAt?: string;
}

const SOFTWARE_VERSIONS_TTL_MS = 5 * 60_000;
const SOFTWARE_VERSIONS_CACHE_MAX = 40;
const softwareVersionsCache = new Map<string, { at: number; data: VersionsResponse }>();

/** 获取指定软件的历史版本列表（最多 10 个） */
export async function getSoftwareVersions(id: string): Promise<VersionsResponse> {
  const cached = softwareVersionsCache.get(id);
  if (cached && Date.now() - cached.at < SOFTWARE_VERSIONS_TTL_MS) return cached.data;
  if (cached) softwareVersionsCache.delete(id);
  const data = await request<VersionsResponse>(`/api/catalog/${encodeURIComponent(id)}/versions`);
  softwareVersionsCache.set(id, { at: Date.now(), data });
  if (softwareVersionsCache.size > SOFTWARE_VERSIONS_CACHE_MAX) {
    const oldest = softwareVersionsCache.keys().next().value;
    if (oldest) softwareVersionsCache.delete(oldest);
  }
  return data;
}

// ===== 下载源健康检测 =====

/** 单个源的服务端探测结果 */
export interface SourceHealthItem {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  /** HTTP 状态码；0 表示超时/网络错误 */
  status: number;
  /** 响应耗时（毫秒） */
  latency: number;
  /** 是否支持 Range 断点续传 */
  acceptRanges: boolean;
  /** 文件总字节数，未知时为 null */
  size: number | null;
}

export interface SourceHealthResponse {
  id: string;
  platform: string;
  architecture: string | null;
  version: string;
  /** 探测时间（ISO） */
  checkedAt: string;
  /** 是否为 10 分钟内的缓存结果 */
  cached: boolean;
  sources: SourceHealthItem[];
}

/**
 * 获取指定软件各下载源的服务端探测结果。
 *
 * 服务端用与真实下载相同的候选源规则发 HEAD/Range 请求，能拿到 HTTP 状态码，
 * 因此可识别「镜像站尚未同步新版本」这类 404，弥补浏览器 no-cors 测速看不到状态的盲区。
 */
export async function getSourceHealth(
  softwareId: string,
  platform: string,
  architecture?: string | null,
  version?: string | null,
): Promise<SourceHealthResponse> {
  const query = new URLSearchParams({ platform });
  if (architecture) query.set('arch', architecture);
  if (version) query.set('version', version);
  return request<SourceHealthResponse>(
    `/api/sources/${encodeURIComponent(softwareId)}?${query.toString()}`,
  );
}

// ===== 下载失效上报 =====

/** 失效上报结果 */
export interface ReportResult {
  /** 该软件累计的「不同上报者」数量 */
  count: number;
  /** 是否已达「暂不可用」阈值 */
  hidden: boolean;
  /** 是否为重复上报（同一来源，未计入） */
  duplicate: boolean;
  /** 服务端复核结果：reachable=源仍可访问，unreachable=全部不可达，unknown=未复核/超时 */
  verified: 'reachable' | 'unreachable' | 'unknown';
}

/** 上报 PoW 难度缓存：由服务端下发，避免前后端配置漂移 */
let reportDifficultyCache: number | null = null;

/** 获取上报所需的工作量证明难度（GET /api/report/challenge），失败时回退默认值 */
async function getReportChallenge(): Promise<number> {
  if (reportDifficultyCache !== null) return reportDifficultyCache;
  try {
    const r = await request<{ ok: boolean; version: string; difficulty: number }>('/api/report/challenge');
    reportDifficultyCache = Number.isFinite(r.difficulty) ? r.difficulty : DEFAULT_POW_DIFFICULTY;
  } catch {
    reportDifficultyCache = DEFAULT_POW_DIFFICULTY;
  }
  return reportDifficultyCache;
}

/**
 * 上报一次「下载失效」。
 *
 * 前端在用户点击「反馈失效」时调用：
 * 1. 取本设备匿名指纹 X-Device-Id；
 * 2. 从服务端拉取 PoW 难度并求出 nonce（用户无感）；
 * 3. 携带 X-Device-Id / X-Pow-Nonce 提交。
 *
 * 服务端按「IP+UA 哈希 + 设备指纹」去重，同一来源重复上报只计一次。
 */
export async function reportFailure(
  softwareId: string,
  platform: 'windows' | 'macos' | 'linux' = 'windows',
): Promise<ReportResult> {
  const deviceId = getDeviceId();
  const difficulty = await getReportChallenge();
  const nonce = solveReportPow(softwareId, deviceId, difficulty);
  if (nonce < 0) {
    throw new ApiError('工作量证明计算失败，请重试', 0, 'pow_failed');
  }
  return request<{
    ok: boolean;
    id: string;
    count: number;
    hidden: boolean;
    duplicate: boolean;
    verified?: ReportResult['verified'];
  }>(
    `/api/report/${encodeURIComponent(softwareId)}?platform=${platform}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-Device-Id': deviceId,
        'X-Pow-Nonce': String(nonce),
      },
    },
  ).then((r) => {
    softwareDetailCache.delete(softwareId);
    return {
      count: r.count,
      hidden: r.hidden,
      duplicate: r.duplicate ?? false,
      verified: r.verified ?? 'unknown',
    };
  });
}

/** 失效上报汇总条目（GET /api/report） */
export interface FailureReportEntry {
  id: string;
  /** 软件名称；后端无法匹配目录时回落为 id */
  name: string;
  /** 不同上报者数量 */
  count: number;
  /** 最近一次上报时间（ISO） */
  lastReported: string;
  /** 上报是否仍在有效期内；false 表示已过期，不再影响可用性 */
  active: boolean;
  /** 是否因上报达到阈值被标记为「暂不可用」 */
  unavailable: boolean;
}

/**
 * 获取失效上报汇总，用于状态页公示处理进度。
 * 返回按上报人数降序的列表与当前生效阈值。
 */
export async function getFailureReports(): Promise<{ data: FailureReportEntry[]; threshold: number }> {
  return request<{ data: FailureReportEntry[]; threshold: number }>('/api/report');
}

// ===== 同步与链接健康（公开） =====

/** 单批同步健康度 */
export interface SyncHealthInfo {
  /** 最近一批同步时间（ISO） */
  lastBatchAt: string;
  lastBatchSuccess: number;
  lastBatchFailed: number;
  /** 最近一次完成整轮覆盖的时间（从未完成为 null） */
  lastCycleCompletedAt: string | null;
  cyclesCompleted: number;
  lastBatchErrors?: { id: string; error: string }[];
  /** 成功但链接可疑的条目（版本不一致 / 大小明显偏离） */
  lastBatchWarnings?: { id: string; warning: string }[];
}

/** 连续失败达到阈值的条目 */
export interface SyncPersistentFailure {
  id: string;
  count: number;
  error: string;
  lastFailAt: string;
}

export interface SyncRetryStatus {
  id: string;
  name: string;
  attempt: number;
  nextRetryAt: string;
  lastError: string;
}

/** 同步状态（GET /api/sync） */
export interface SyncStatusResponse {
  total: number;
  synced: number;
  autoSyncable: number;
  cursor: number;
  pending: number;
  health: SyncHealthInfo | null;
  persistentFailures: SyncPersistentFailure[];
  retries: SyncRetryStatus[];
  /** 定时同步是否可能已停滞 */
  stale: boolean;
  items: {
    id: string;
    name: string;
    version: string;
    lastSyncedAt: string | null;
    syncType: string;
    platforms: string[];
  }[];
}

/**
 * 获取同步状态与链接健康度。
 *
 * 用于状态页向普通用户公示：最近一次同步结果、可疑链接、持续失效条目，
 * 让「数据是否新鲜、链接是否可信」不再只能靠调接口自查。
 */
export async function getSyncStatus(): Promise<SyncStatusResponse> {
  return request<SyncStatusResponse>('/api/sync');
}

/** 查询单个软件的自动重试与持续失败状态，不触发同步。 */
export async function getSyncRetryStatus(id: string): Promise<{
  id: string;
  name: string;
  syncType: string;
  retry: Omit<SyncRetryStatus, 'id' | 'name'> | null;
  persistentFailure: SyncPersistentFailure | null;
}> {
  return request(`/api/sync/${encodeURIComponent(id)}`);
}

/** 导出 API 基础地址，供需要直接拼接路径的场景使用 */
export { API_BASE };

// ===== 后端健康检查 =====

/** 后端健康检查结果 */
export interface HealthResult {
  /** 后端是否可达且返回 status=ok */
  ok: boolean;
  /** 后端版本号（可达时返回） */
  version?: string;
  /** 后端软件目录条目数（可达时返回） */
  catalogCount?: number;
}

// Layout 可能同时收到初始挂载、visibilitychange 和 online 事件；短 TTL
// 既能保持顶栏状态足够新鲜，也避免这些事件在同一瞬间重复请求 health。
const HEALTH_CACHE_TTL_MS = 5_000;
let healthCache: { at: number; result: HealthResult } | null = null;
let healthInFlight: Promise<HealthResult> | null = null;

/**
 * 探测后端健康状态（GET /api/health）。
 *
 * 用于顶栏真实连接状态指示：可达且返回 status=ok 视为 ONLINE，否则 OFFLINE。
 * 使用独立短超时（默认 4s），任何异常都收敛为 { ok: false }，不抛出。
 */
export async function checkHealth(timeoutMs = 4000): Promise<HealthResult> {
  const now = Date.now();
  if (healthCache && now - healthCache.at < HEALTH_CACHE_TTL_MS) {
    return healthCache.result;
  }
  if (healthInFlight) return healthInFlight;

  healthInFlight = checkHealthUncached(timeoutMs);
  try {
    const result = await healthInFlight;
    healthCache = { at: Date.now(), result };
    return result;
  } finally {
    healthInFlight = null;
  }
}

async function checkHealthUncached(timeoutMs: number): Promise<HealthResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${API_BASE}/api/health`, {
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return { ok: false };
    const data = (await resp.json()) as {
      status?: string;
      version?: string;
      catalogCount?: number;
    };
    return {
      ok: data?.status === 'ok',
      version: data?.version,
      catalogCount: data?.catalogCount,
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}
