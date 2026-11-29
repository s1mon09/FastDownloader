/**
 * 搜索引擎主动提交
 *
 * 当软件版本同步后内容发生变化时，主动把对应详情页推送给搜索引擎，加快收录速度。
 * 当前仅使用 IndexNow（Bing / Yandex / Naver 等共享的即时收录协议）。
 * 百度公开的普通收录示例仅提供 HTTP 查询参数 token 接口，不能安全传递密钥，
 * 因此在供应商提供可验证的 HTTPS 凭据传输方案前保持禁用。
 *
 * IndexNow 约束（协议要求）：
 * - 一次请求的 urlList 必须全部属于同一个 host；
 * - 该 host 根目录下需能访问校验文件 https://<host>/<key>.txt。
 */

import type { Env } from './types';
import type { SyncResult } from './sync';

/** IndexNow 校验密钥（与站点根目录下的 <key>.txt 内容一致） */
const INDEXNOW_KEY = '37c9e89f3018e29485ad41828ffdfc70';

/** 站点规范域名 */
const SITE_ORIGIN = 'https://kodao.site';

/** IndexNow 共享端点，会自动分发给各参与搜索引擎 */
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

/** 单次请求 URL 上限（协议上限 10000） */
const MAX_URLS_PER_REQUEST = 10000;

/** 待重试队列上限：只保留最近一次提交失败的 URL，避免 KV 值膨胀 */
const MAX_PENDING = 200;

/** 首次重试等待时间；之后按次数翻倍，避免失败后每次 cron 重复提交同一批 URL */
const RETRY_BASE_MS = 15 * 60 * 1000;
/** 退避上限，防止长期失败时预约时间无限延后 */
const RETRY_MAX_MS = 6 * 60 * 60 * 1000;

/** 提交统计的 KV 键 */
const STATS_KEY = 'indexnow:stats:v1';
/** 待重试 URL 的 KV 键 */
const PENDING_KEY = 'indexnow:pending:v1';
/** 已提交过的新收录条目 id（避免每次 cron 重复播种） */
const SEEDED_IDS_KEY = 'indexnow:seeded-ids:v1';

export interface IndexNowStats {
  /** 最后一次提交时间（ISO）；从未提交时为空字符串 */
  lastAt: string;
  /** 最后一次提交的 URL 数量 */
  lastUrls: number;
  /** IndexNow 通道最后一次是否成功 */
  lastIndexNowOk: boolean;
  /** 最后一次提交的 HTTP 状态码；网络异常为 0，便于排查 403/429 等失败原因 */
  lastStatus: number;
  /** 最后一次网络异常的错误信息（截断保存）；HTTP 失败或成功时为空字符串 */
  lastError: string;
  /** 累计提交次数 */
  totalRuns: number;
  /** 累计提交 URL 数（含重复提交） */
  totalUrls: number;
}

const EMPTY_STATS: IndexNowStats = {
  lastAt: '',
  lastUrls: 0,
  lastIndexNowOk: false,
  lastStatus: 0,
  lastError: '',
  totalRuns: 0,
  totalUrls: 0,
};

/** 待重试队列的存储结构（含退避信息）；旧版纯数组也会被兼容读取 */
interface PendingState {
  urls: string[];
  /** 已连续失败次数，用于计算退避间隔 */
  attempts: number;
  /** 下次允许重试的时间（ISO）；空字符串表示立即可重试 */
  nextRetryAt: string;
}

/** 按失败次数计算退避间隔：15 分钟起翻倍，上限 6 小时 */
function retryDelayMs(attempts: number): number {
  const exponent = Math.min(Math.max(0, attempts - 1), 6);
  return Math.min(RETRY_BASE_MS * 2 ** exponent, RETRY_MAX_MS);
}

async function readStats(env: Env): Promise<IndexNowStats> {
  try {
    const raw = await env.CATALOG_CACHE.get(STATS_KEY, 'json');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_STATS };
    const data = raw as Partial<IndexNowStats>;
    return {
      lastAt: typeof data.lastAt === 'string' && Number.isFinite(Date.parse(data.lastAt)) ? data.lastAt : '',
      lastUrls: Number.isSafeInteger(data.lastUrls) && (data.lastUrls ?? -1) >= 0 ? data.lastUrls! : 0,
      lastIndexNowOk: typeof data.lastIndexNowOk === 'boolean' ? data.lastIndexNowOk : false,
      lastStatus: Number.isSafeInteger(data.lastStatus) && (data.lastStatus ?? -1) >= 0
        && (data.lastStatus ?? 600) <= 599 ? data.lastStatus! : 0,
      lastError: typeof data.lastError === 'string' ? data.lastError.slice(0, 160) : '',
      totalRuns: Number.isSafeInteger(data.totalRuns) && (data.totalRuns ?? -1) >= 0 ? data.totalRuns! : 0,
      totalUrls: Number.isSafeInteger(data.totalUrls) && (data.totalUrls ?? -1) >= 0 ? data.totalUrls! : 0,
    };
  } catch {
    return { ...EMPTY_STATS };
  }
}

/** 仅接受本站首页与软件详情页，避免损坏/篡改的 KV 队列提交第三方 URL。 */
function isSubmittableUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && url.origin === SITE_ORIGIN
      && url.username === ''
      && url.password === ''
      && url.search === ''
      && url.hash === ''
      && (url.pathname === '/' || /^\/software\/[^/]+\/$/.test(url.pathname));
  } catch {
    return false;
  }
}

/** 读取待重试队列（URL + 退避信息），兼容旧版纯数组格式 */
async function readPendingState(env: Env): Promise<PendingState> {
  const empty: PendingState = { urls: [], attempts: 0, nextRetryAt: '' };
  try {
    const raw = await env.CATALOG_CACHE.get(PENDING_KEY, 'json');
    if (Array.isArray(raw)) {
      return { ...empty, urls: raw.filter(isSubmittableUrl).slice(0, MAX_PENDING) };
    }
    if (!raw || typeof raw !== 'object') return empty;
    const data = raw as Partial<{ urls: unknown; attempts: unknown; nextRetryAt: unknown }>;
    const urls = Array.isArray(data.urls) ? data.urls.filter(isSubmittableUrl).slice(0, MAX_PENDING) : [];
    return {
      urls,
      attempts: Number.isSafeInteger(data.attempts) && (data.attempts as number) >= 0 ? data.attempts as number : 0,
      nextRetryAt: typeof data.nextRetryAt === 'string' && Number.isFinite(Date.parse(data.nextRetryAt))
        ? data.nextRetryAt
        : '',
    };
  } catch {
    return empty;
  }
}

/** 读取上一次提交失败、等待下次一并重试的 URL */
export async function readPendingUrls(env: Env): Promise<string[]> {
  return (await readPendingState(env)).urls;
}

/** 供状态接口使用：提交统计 + 待重试队列概览 */
export async function readIndexNowStatus(env: Env): Promise<{
  stats: IndexNowStats;
  pendingCount: number;
  pendingSample: string[];
}> {
  const [stats, pending] = await Promise.all([readStats(env), readPendingUrls(env)]);
  return { stats, pendingCount: pending.length, pendingSample: pending.slice(0, 10) };
}

/** 由软件 id 生成详情页 URL（Pages 会为目录 index.html 补尾斜杠，故此处保持一致） */
export function softwareUrl(id: string): string {
  return `${SITE_ORIGIN}/software/${encodeURIComponent(id)}/`;
}

interface SubmitOutcome {
  ok: boolean;
  /** HTTP 状态码；网络异常时为 0 */
  status: number;
  /** 网络异常的错误信息；其余情况为空字符串 */
  error: string;
}

/**
 * 提交同一 host 的一批 URL。
 * 失败不抛出异常（搜索引擎提交不应影响同步主流程），返回结果与状态码供排查。
 */
export async function submitUrls(urls: string[]): Promise<SubmitOutcome> {
  const safeUrls = urls.filter(isSubmittableUrl).slice(0, MAX_URLS_PER_REQUEST);
  if (safeUrls.length === 0) return { ok: true, status: 200, error: '' };
  try {
    const res = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(SITE_ORIGIN).host,
        key: INDEXNOW_KEY,
        keyLocation: `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`,
        urlList: safeUrls,
      }),
    });
    return { ok: res.ok, status: res.status, error: '' };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: (err instanceof Error ? err.message : String(err)).slice(0, 160),
    };
  }
}

/**
 * 百度普通收录已安全禁用。
 *
 * 百度官方文档当前展示的 API 使用 HTTP 且把 token 放在查询参数中。该传输方式会
 * 泄露密钥给网络路径和日志，故绝不在 Worker 中发送 BAIDU_TOKEN。保留函数签名以免
 * 破坏同步调用方；如未来有经验证的 HTTPS API，应另行实现并先轮换旧 token。
 */
export async function submitToBaidu(_urls: string[], token?: string): Promise<boolean> {
  if (token) {
    console.warn('[baidu] submission disabled: the documented endpoint is HTTP-only and would expose BAIDU_TOKEN');
  }
  return false;
}

/**
 * 读取「已经主动提交过」的新收录条目 id 集合。
 * KV 损坏时返回空集合，让下次 cron 重新播种（重复提交同一 URL 无害）。
 */
async function readSeededIds(env: Env): Promise<Set<string>> {
  try {
    const raw = await env.CATALOG_CACHE.get(SEEDED_IDS_KEY, 'json');
    return new Set(Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * 把「尚未主动提交过」的目录条目详情页提交给搜索引擎。
 *
 * `submitChangedSoftware` 只提交版本发生变化的页面；新收录软件如果部署时
 * 版本号已是最新，就永远不会进入变化列表，搜索引擎只能等爬虫自然发现。
 * 这里按 id 记录已提交集合，每次 cron 只为新增条目播种一次，页面数量与
 * 目录规模无关（日常 0 请求，仅新增软件时提交对应页面）。
 */
export async function submitNewCatalogEntries(ids: string[], env: Env): Promise<number> {
  const seeded = await readSeededIds(env);
  const pending = [...new Set(ids.filter((id) => !seeded.has(id)))];
  if (pending.length === 0) return 0;

  const urls = pending.map(softwareUrl);
  const outcome = await submitUrls(urls);
  if (!outcome.ok) return 0;

  // 只保留最近 5000 个 id，防止 KV 值随长期运行无限增长
  const next = [...seeded, ...pending].slice(-5000);
  try {
    await env.CATALOG_CACHE.put(SEEDED_IDS_KEY, JSON.stringify(next));
  } catch {
    /* 写入失败只会导致下次重复提交同一批 URL，不影响主流程 */
  }
  return urls.length;
}

/**
 * 同步结果中挑出版本真正发生变化的软件，连同首页一起提交到各搜索引擎。
 * 页面 URL 不变但内容已更新，正是主动提交适合的场景。
 *
 * 上一次提交失败的 URL 会存入 KV，并按失败次数指数退避（15 分钟起翻倍、上限 6 小时）：
 * 只有退避到期或出现新变化时才重新提交，且与新增 URL 合并为一次请求，
 * 既不会在每 15 分钟的 cron 里重复提交同一批 URL，也不会额外增加子请求。
 * 提交结果写入统计，供 `GET /api/indexnow` 查看。
 *
 * @returns 实际提交的 URL 数量（无变化且无待重试项时为 0）
 */
export async function submitChangedSoftware(results: SyncResult[], env: Env): Promise<number> {
  const changed = results
    .filter((r) => r.ok && r.newVersion && r.newVersion !== r.oldVersion)
    .map((r) => softwareUrl(r.id));

  const pending = await readPendingState(env);
  const now = Date.now();
  const retryDue = pending.urls.length > 0
    && (pending.nextRetryAt === '' || Date.parse(pending.nextRetryAt) <= now);
  // 没有新变化、待重试项也还没到退避时间时直接跳过，避免每次 cron 重发同一批 URL
  if (changed.length === 0 && !retryDue) return 0;

  // 首页 + 新变化 + 到期的待重试，去重后一次提交
  const urls = [...new Set([
    `${SITE_ORIGIN}/`,
    ...changed,
    ...(retryDue ? pending.urls : []),
  ])].slice(0, MAX_URLS_PER_REQUEST);

  const outcome = await submitUrls(urls);

  // 提交失败就把这批 URL 连同尚未到期的旧队列留到下次一并重试（成功则清空）
  try {
    const next: PendingState = outcome.ok
      ? { urls: [], attempts: 0, nextRetryAt: '' }
      : {
        urls: [...new Set([...urls, ...pending.urls])].slice(0, MAX_PENDING),
        attempts: pending.attempts + 1,
        nextRetryAt: new Date(now + retryDelayMs(pending.attempts + 1)).toISOString(),
      };
    await env.CATALOG_CACHE.put(PENDING_KEY, JSON.stringify(next));
  } catch {
    /* 统计与重试队列写入失败不影响同步主流程 */
  }

  const previous = await readStats(env);
  const stats: IndexNowStats = {
    lastAt: new Date().toISOString(),
    lastUrls: urls.length,
    lastIndexNowOk: outcome.ok,
    lastStatus: outcome.status,
    lastError: outcome.error,
    totalRuns: previous.totalRuns + 1,
    totalUrls: previous.totalUrls + urls.length,
  };
  try {
    await env.CATALOG_CACHE.put(STATS_KEY, JSON.stringify(stats));
  } catch {
    /* 同上 */
  }
  return urls.length;
}
