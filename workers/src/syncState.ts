/**
 * 同步状态（游标 / 健康度 / 失败记录 / 重试队列）
 *
 * 这些状态每 15 分钟由 cron 更新一次，原先分散在 4 个 KV key 中：
 * 每次批次要读 4 次、写 4 次，既消耗免费版 KV 写入额度，又存在
 * 「读-改-写」跨请求竞态（手动同步与 cron 可能互相覆盖）。
 *
 * 现改为由单个 SQLite Durable Object 持有：读写都在 DO 内原子完成，
 * 只占 1 次对象请求。本文件只包含纯函数与类型，不依赖 Env，
 * 便于单元测试，也便于 DO 与 KV 回退路径共用同一套合并逻辑。
 */

import type { SoftwareEntry } from './types';

/** 同步健康度：最近一批结果与整轮完成情况，用于观测定时同步是否正常推进 */
export interface SyncHealth {
  /** 最近一次分批同步时间（ISO） */
  lastBatchAt: string;
  /** 最近一批成功同步的条目数 */
  lastBatchSuccess: number;
  /** 最近一批失败的条目数 */
  lastBatchFailed: number;
  /** 最近一次完成整轮覆盖的时间（从未完成为 null） */
  lastCycleCompletedAt: string | null;
  /** 累计完成的整轮数 */
  cyclesCompleted: number;
  /** 最近一批失败条目的原因（便于排查；最多保留若干条） */
  lastBatchErrors?: { id: string; error: string }[];
  /** 最近一批「成功但链接可疑」的条目（版本不一致或大小明显偏离），最多若干条 */
  lastBatchWarnings?: { id: string; warning: string }[];
}

/** 单条失败记录（存于 failures map，以条目 id 为键，故自身不含 id） */
export interface SyncFailureRecord {
  /** 连续失败次数 */
  count: number;
  /** 最近一次错误信息 */
  error: string;
  /** 最近一次失败时间（ISO） */
  lastFailAt: string;
}

/** 暴露给健康度的「持续失效」条目（带条目 id） */
export interface SyncFailureDetail extends SyncFailureRecord {
  id: string;
}

/** 条目连续失败记录：id → 详情 */
export type SyncFailureMap = Record<string, SyncFailureRecord>;

export interface SyncRetryRecord {
  attempt: number;
  nextRetryAt: string;
  lastError: string;
}

export type SyncRetryMap = Record<string, SyncRetryRecord>;

/** DO / KV 中持久化的完整同步状态 */
export interface SyncState {
  /** 下一批在可同步列表中的起始下标 */
  cursor: number;
  /** 最近一批健康度；从未同步时为 null */
  health: SyncHealth | null;
  /** 条目连续失败记录 */
  failures: SyncFailureMap;
  /** 单软件重试队列 */
  retries: SyncRetryMap;
}

/** 连续失败达到该次数即视为「持续失效」，会在健康度中单列以便排查 */
export const SYNC_FAILURE_THRESHOLD = 3;

/** 单个同步结果中状态合并所需的字段（SyncResult 结构兼容） */
export interface SyncResultLike {
  id: string;
  ok: boolean;
  error?: string;
  warning?: string;
}

/** 与同步状态同一事务提交的目录条目补丁。 */
export interface SyncCatalogUpdate {
  /** 条目 id，同时作为 DO 存储键 */
  id: string;
  /** 同步后的完整条目；失败条目不提交，保留 last-known-good */
  entry: SoftwareEntry;
  /** 读取快照时该条目的 lastSyncedAt；用于拒绝同条目的过期提交 */
  baseLastSyncedAt?: string | null;
}

/** 一批同步完成后提交给状态存储的内容 */
export interface SyncBatchCommit {
  /** 下一批起始下标 */
  nextCursor: number;
  /** 本批完成时间（ISO） */
  syncedAt: string;
  /** 本批是否完成一轮完整覆盖 */
  cycleCompleted: boolean;
  /** 本批成功条目数 */
  success: number;
  /** 本批失败条目数 */
  failed: number;
  /** 本批各条目结果 */
  results: SyncResultLike[];
  /** 可选：与游标/健康状态原子提交的目录条目补丁 */
  catalogUpdates?: SyncCatalogUpdate[];
}

/** 仅记录失败变化的提交（单条同步路径使用） */
export interface SyncFailuresCommit {
  /** 记录时间（ISO） */
  syncedAt: string;
  /** 本次同步结果 */
  results: SyncResultLike[];
  /** 可选：单条同步成功时与失败状态原子提交的目录条目 */
  catalogUpdates?: SyncCatalogUpdate[];
}

export function emptySyncState(): SyncState {
  return { cursor: 0, health: null, failures: {}, retries: {} };
}

/**
 * 这类错误描述的是单次 Worker 调用的资源预算，而不是软件上游永久失效。
 * 批次大小调整后，旧记录也不应继续触发健康监控告警。
 */
export function isTransientInfrastructureFailure(error: string): boolean {
  return /Too many subrequests by single Worker invocation/i.test(error);
}

export function retryDelayMs(error: string, attempt: number): number {
  if (/HTTP 4\d\d/i.test(error)) return 6 * 3600 * 1000;
  return Math.min(6 * 3600 * 1000, 10 * 60 * 1000 * 2 ** Math.max(0, attempt - 1));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** 归一化失败记录：过滤非对象、非法计数与瞬时基础设施错误 */
export function normalizeFailures(value: unknown): SyncFailureMap {
  if (!isRecord(value)) return {};
  const out: SyncFailureMap = {};
  for (const [id, raw] of Object.entries(value)) {
    if (!isRecord(raw)) continue;
    if (!Number.isFinite(raw.count)) continue;
    const error = String(raw.error ?? 'unknown');
    if (isTransientInfrastructureFailure(error)) continue;
    out[id] = {
      count: (raw.count as number) >= 0 ? (raw.count as number) : 0,
      error,
      lastFailAt: typeof raw.lastFailAt === 'string' ? raw.lastFailAt : '',
    };
  }
  return out;
}

/** 归一化重试队列：过滤非法 attempt / nextRetryAt */
export function normalizeRetries(value: unknown): SyncRetryMap {
  if (!isRecord(value)) return {};
  const out: SyncRetryMap = {};
  for (const [id, raw] of Object.entries(value)) {
    if (!isRecord(raw) || !Number.isFinite(raw.attempt) || typeof raw.nextRetryAt !== 'string') continue;
    out[id] = {
      attempt: raw.attempt as number,
      nextRetryAt: raw.nextRetryAt,
      lastError: String(raw.lastError ?? 'unknown'),
    };
  }
  return out;
}

/** 归一化完整状态：兼容旧 KV 中的宽松格式 */
export function normalizeSyncState(value: unknown): SyncState {
  if (!isRecord(value)) return emptySyncState();
  const cursor = Number.isFinite(value.cursor) && (value.cursor as number) >= 0
    ? Math.floor(value.cursor as number)
    : 0;
  return {
    cursor,
    health: isRecord(value.health) ? (value.health as unknown as SyncHealth) : null,
    failures: normalizeFailures(value.failures),
    retries: normalizeRetries(value.retries),
  };
}

function nextFailures(
  previous: SyncFailureMap,
  results: SyncResultLike[],
  at: string,
): SyncFailureMap {
  const failures: SyncFailureMap = { ...previous };
  for (const result of results) {
    if (result.ok) {
      delete failures[result.id];
    } else if (isTransientInfrastructureFailure(result.error ?? '')) {
      // 子请求预算是本次调用级别的瞬时问题，不累计为软件级持续失败。
      delete failures[result.id];
    } else {
      failures[result.id] = {
        count: (previous[result.id]?.count ?? 0) + 1,
        error: (result.error ?? 'unknown').slice(0, 200),
        lastFailAt: at,
      };
    }
  }
  return failures;
}

function nextRetries(
  previous: SyncRetryMap,
  results: SyncResultLike[],
  at: string,
): SyncRetryMap {
  const retries: SyncRetryMap = { ...previous };
  const now = Date.parse(at) || Date.now();
  for (const result of results) {
    if (result.ok) {
      delete retries[result.id];
      continue;
    }
    const attempt = (previous[result.id]?.attempt ?? 0) + 1;
    const error = (result.error ?? 'unknown').slice(0, 200);
    retries[result.id] = {
      attempt,
      nextRetryAt: new Date(now + retryDelayMs(error, attempt)).toISOString(),
      lastError: error,
    };
  }
  return retries;
}

/** 合并一批同步结果：更新游标、健康度、失败记录与重试队列 */
export function applyBatchToState(previous: SyncState, batch: SyncBatchCommit): SyncState {
  const cursor = Number.isFinite(batch.nextCursor) && batch.nextCursor >= 0
    ? Math.floor(batch.nextCursor)
    : previous.cursor;
  const health: SyncHealth = {
    lastBatchAt: batch.syncedAt,
    lastBatchSuccess: batch.success,
    lastBatchFailed: batch.failed,
    lastCycleCompletedAt: batch.cycleCompleted
      ? batch.syncedAt
      : (previous.health?.lastCycleCompletedAt ?? null),
    cyclesCompleted: (previous.health?.cyclesCompleted ?? 0) + (batch.cycleCompleted ? 1 : 0),
    // 失败原因（最多 30 条、每条错误截断到 200 字符，控制记录体积）
    lastBatchErrors: batch.results
      .filter((result) => !result.ok)
      .slice(0, 30)
      .map((result) => ({ id: result.id, error: (result.error ?? 'unknown').slice(0, 200) })),
    // 成功但链接可疑的条目（版本不一致 / 大小明显偏离），同样截断控制体积
    lastBatchWarnings: batch.results
      .filter((result) => result.ok && result.warning)
      .slice(0, 30)
      .map((result) => ({ id: result.id, warning: (result.warning ?? '').slice(0, 200) })),
  };

  return {
    cursor,
    health,
    failures: nextFailures(previous.failures, batch.results, batch.syncedAt),
    retries: nextRetries(previous.retries, batch.results, batch.syncedAt),
  };
}

/**
 * 仅合并失败记录（单条同步路径使用，不触碰游标/健康度）。
 *
 * 单条同步成功后同时清理该条目的重试项：否则手动修复成功的软件
 * 仍会被下一批 cron 当作「到期重试」再同步一次，白白消耗上游请求。
 * 失败时不改动重试队列，避免手动尝试打乱 cron 计算的退避节奏。
 */
export function applyFailuresToState(previous: SyncState, commit: SyncFailuresCommit): SyncState {
  const retries = { ...previous.retries };
  for (const result of commit.results) {
    if (result.ok) delete retries[result.id];
  }
  return {
    ...previous,
    failures: nextFailures(previous.failures, commit.results, commit.syncedAt),
    retries,
  };
}

/** 状态是否完全一致：一致时可跳过持久化写入 */
export function syncStateEqual(a: SyncState, b: SyncState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * 从连续失败记录派生出「持续失效」条目（连续失败次数 ≥ 阈值），按次数降序，最多 30 条。
 *
 * 由状态 / 健康接口实时派生，而非缓存在健康度记录里 —— 这样手动单条修复后
 * 能立即从 `persistentFailures` 中消失，无需等待下一轮周期。
 */
export function derivePersistentFailures(failures: SyncFailureMap): SyncFailureDetail[] {
  return Object.entries(failures)
    .filter(([, v]) => v.count >= SYNC_FAILURE_THRESHOLD)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 30)
    .map(([id, v]) => ({ id, ...v }));
}
