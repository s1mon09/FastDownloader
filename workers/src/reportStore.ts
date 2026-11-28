/*
 * 下载失效上报存储：迁移前兼容 reports:v1，激活后由 Durable Object 原子维护记录。
 * legacy KV 写路径经共享 DO 租约串行化；迁移时暂停反馈写入并提供明确可重试响应。
 */
import type { Env } from './types';
import {
  acquireLegacyWrite,
  AggregateStoreError,
  readActiveReports,
  recordActiveReport,
  releaseLegacyWrite,
} from './aggregateStore';

const REPORTS_KEY = 'reports:v1';
/** 旧 KV 数据 TTL：180 天；DO 激活后在读取/写入时惰性执行相同的过期策略。 */
const REPORTS_TTL = 86400 * 180;
const DEFAULT_HIDE_THRESHOLD = 5;
const MAX_IDENTITIES = 200;
// 2 分钟：上报状态只影响「暂不可用」标记，无需秒级一致；
// 拉长 isolate 级缓存可显著减少目录/详情接口的 KV 读取。
const REPORTS_MEMORY_TTL_MS = 2 * 60_000;
const EMPTY_REPORTS: ReportsV1 = { software: {} };

/** 单个软件的上报记录 */
export interface ReportRecord {
  count: number;
  lastReported: string;
  reporters?: string[];
  devices?: string[];
  version?: string;
}

/** 上报聚合结构 */
export interface ReportsV1 {
  software: Record<string, ReportRecord>;
}

/** isolate 级读取缓存；DO / KV 写入成功后失效本实例快照。 */
const reportsMemory = new WeakMap<object, { at: number; revision: number; data: ReportsV1 }>();
const reportsRevisions = new WeakMap<object, number>();

function cacheKeyOf(env: Env): object {
  const kv = env.CATALOG_CACHE as unknown;
  return (kv && typeof kv === 'object' ? kv : {}) as object;
}

function reportsRevision(key: object): number {
  return reportsRevisions.get(key) ?? 0;
}

function invalidateReportsCache(env: Env): void {
  const key = cacheKeyOf(env);
  reportsRevisions.set(key, reportsRevision(key) + 1);
  reportsMemory.delete(key);
}

function cacheReportsIfCurrent(env: Env, data: ReportsV1, revision: number): void {
  const key = cacheKeyOf(env);
  if (reportsRevision(key) === revision) {
    reportsMemory.set(key, { at: Date.now(), revision, data });
  }
}

/** 验证并规范化 KV/DO 数据，隔离历史或人工写入的畸形记录。 */
function normalizeReports(data: unknown): ReportsV1 {
  if (
    !data
    || typeof data !== 'object'
    || !('software' in data)
    || !data.software
    || typeof data.software !== 'object'
    || Array.isArray(data.software)
  ) {
    return { software: Object.create(null) as Record<string, ReportRecord> };
  }

  const software = Object.create(null) as Record<string, ReportRecord>;
  for (const [id, value] of Object.entries(data.software)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const record = value as Partial<ReportRecord>;
    if (!Number.isSafeInteger(record.count) || (record.count ?? -1) < 0) continue;
    software[id] = {
      count: record.count!,
      lastReported: typeof record.lastReported === 'string' ? record.lastReported : '',
      ...(Array.isArray(record.reporters)
        ? { reporters: record.reporters.filter((item): item is string => typeof item === 'string').slice(-MAX_IDENTITIES) }
        : {}),
      ...(Array.isArray(record.devices)
        ? { devices: record.devices.filter((item): item is string => typeof item === 'string').slice(-MAX_IDENTITIES) }
        : {}),
      ...(typeof record.version === 'string' ? { version: record.version } : {}),
    };
  }
  return { software };
}

/** 读取旧 KV 结构；供迁移、legacy 读和写租约内更新使用，不使用展示缓存。 */
export async function getLegacyReportsSnapshotForMigration(env: Env): Promise<ReportsV1> {
  return normalizeReports(await env.CATALOG_CACHE.get<unknown>(REPORTS_KEY, 'json'));
}

/** 当前反馈状态：DO 激活后读取 DO，迁移前保留 reports:v1 响应兼容。 */
export async function getReports(env: Env): Promise<ReportsV1> {
  const key = cacheKeyOf(env);
  const revision = reportsRevision(key);
  const memo = reportsMemory.get(key);
  if (memo && memo.revision === revision && Date.now() - memo.at < REPORTS_MEMORY_TTL_MS) {
    return memo.data;
  }

  const stored = await readActiveReports(env);
  const data = stored.phase === 'active'
    ? normalizeReports(stored.data)
    : await getLegacyReportsSnapshotForMigration(env);
  // 避免并发上报提交后，较早开始的读取再缓存旧快照。
  cacheReportsIfCurrent(env, data, revision);
  return data;
}

/** 供只读展示使用：存储暂不可用时不影响目录/状态页。 */
export async function getReportsForDisplay(env: Env): Promise<ReportsV1> {
  try {
    return await getReports(env);
  } catch (error) {
    console.warn(
      '[reports] snapshot unavailable; serving an empty display snapshot',
      error instanceof Error ? error.message : String(error),
    );
    return EMPTY_REPORTS;
  }
}

/** 「暂不可用」阈值（可用环境变量 REPORT_HIDE_THRESHOLD 覆盖，非法值回落默认） */
export function reportHideThreshold(env: Env): number {
  const raw = Number.parseInt(env.REPORT_HIDE_THRESHOLD ?? '', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_HIDE_THRESHOLD;
}

const DEFAULT_ACTIVE_DAYS = 14;

/**
 * 判断上报记录是否仍在有效期内。过期记录保留供运营查看，但不再影响可用性判定。
 */
export function isReportActive(env: Env, rec: ReportRecord, now = Date.now()): boolean {
  if (!rec.lastReported) return true;
  const raw = Number.parseInt(env.REPORT_ACTIVE_DAYS ?? '', 10);
  const days = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_ACTIVE_DAYS;
  const last = Date.parse(rec.lastReported);
  if (!Number.isFinite(last)) return true;
  return now - last <= days * 86400000;
}

export interface ReportOutcome {
  count: number;
  hidden: boolean;
  duplicate: boolean;
}

function applyLegacyReport(
  reports: ReportsV1,
  softwareId: string,
  reporterKey: string,
  deviceId: string,
  version: string,
  countIt: boolean,
  threshold: number,
  now: string,
): ReportOutcome {
  const prev = Object.prototype.hasOwnProperty.call(reports.software, softwareId)
    ? reports.software[softwareId]
    : undefined;

  const versionChanged = typeof prev?.version === 'string' && prev.version !== version;
  const reporters = !versionChanged && Array.isArray(prev?.reporters) ? prev.reporters : [];
  const devices = !versionChanged && Array.isArray(prev?.devices) ? prev.devices : [];
  const legacyCount = !versionChanged && Number.isFinite(prev?.count) ? (prev?.count as number) : 0;
  const duplicate = !versionChanged && (reporters.includes(reporterKey) || devices.includes(deviceId));

  if (duplicate || reporters.length >= MAX_IDENTITIES || devices.length >= MAX_IDENTITIES) {
    const count = Math.max(legacyCount, reporters.length);
    return { count, hidden: count >= threshold, duplicate: true };
  }

  const nextReporters = [...reporters, reporterKey];
  const next: ReportRecord = {
    count: countIt ? Math.max(legacyCount, nextReporters.length) : legacyCount,
    lastReported: now,
    reporters: nextReporters,
    devices: [...devices, deviceId],
    version,
  };
  reports.software[softwareId] = next;
  return { count: next.count, hidden: next.count >= threshold, duplicate: false };
}

/**
 * 记录失效反馈。重复提交由 reporter OR device 判定；版本变更时重置旧计数。
 * legacy 阶段写租约确保 KV 读改写串行；DO 激活后计数与身份集合原子提交。
 */
export async function recordFailureReport(
  env: Env,
  softwareId: string,
  reporterKey: string,
  deviceId: string,
  version: string,
  countIt = true,
): Promise<ReportOutcome> {
  const threshold = reportHideThreshold(env);
  const now = new Date().toISOString();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const active = await recordActiveReport(env, {
      softwareId,
      reporterKey,
      deviceId,
      version,
      countIt,
      threshold,
      now,
    });
    if (active.phase === 'active') {
      if (
        typeof active.count !== 'number'
        || typeof active.hidden !== 'boolean'
        || typeof active.duplicate !== 'boolean'
      ) {
        throw new AggregateStoreError(503, 'invalid_store_response');
      }
      if (!active.duplicate) invalidateReportsCache(env);
      return { count: active.count, hidden: active.hidden, duplicate: active.duplicate };
    }
    if (active.phase === 'migrating') throw new AggregateStoreError(503, 'storage_migration_in_progress');

    const lease = await acquireLegacyWrite(env);
    if (lease.phase === 'active' || lease.phase === 'migrating') continue;
    if (!lease.token) throw new AggregateStoreError(503, 'legacy_write_busy');

    try {
      const reports = await getLegacyReportsSnapshotForMigration(env);
      const outcome = applyLegacyReport(
        reports,
        softwareId,
        reporterKey,
        deviceId,
        version,
        countIt,
        threshold,
        now,
      );
      if (!outcome.duplicate) {
        await env.CATALOG_CACHE.put(REPORTS_KEY, JSON.stringify(reports), {
          expirationTtl: REPORTS_TTL,
        });
        invalidateReportsCache(env);
      }
      return outcome;
    } finally {
      await releaseLegacyWrite(env, lease.token).catch((error) => {
        console.error(
          '[reports] feedback write committed/read completed but lease release failed; stale lease will be recovered safely',
          error instanceof Error ? error.message : String(error),
        );
      });
    }
  }

  throw new AggregateStoreError(503, 'storage_migration_in_progress');
}
