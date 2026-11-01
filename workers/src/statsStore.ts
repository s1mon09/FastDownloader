/*
 * 下载统计存储：Durable Object 为最终原子写入后端，迁移前安全兼容现有 KV 数据。
 * legacy 阶段的 KV 写入通过 DO 写租约与迁移屏障协调；切换期间的下载计数进入 DO
 * pending 区，seed 会在同一同步事务中合并旧快照与 pending，再原子激活 DO。
 */
import type { Env, SoftwareEntry } from './types';
import catalogData from './data/catalog.json';
import {
  acquireLegacyWrite,
  AggregateStoreError,
  incrementActiveOrPendingStats,
  readActiveStats,
  releaseLegacyWrite,
} from './aggregateStore';

const STATS_KEY = 'stats:v2';
const LEGACY_GLOBAL_KEY = 'stats:global';
const LEGACY_SOFTWARE_PREFIX = 'stats:software:';
const STATS_TTL = 86400 * 30;
const STATS_MEMORY_TTL_MS = 30_000;
const EMPTY_STATS: StatsV2 = { totalDownloads: 0, lastUpdated: null, software: {} };

export interface SoftwareStats {
  downloads: number;
  lastDownloaded: string | null;
}

export interface StatsV2 {
  totalDownloads: number;
  lastUpdated: string | null;
  /** 仅包含 downloads > 0 的软件，键为 software id */
  software: Record<string, SoftwareStats>;
}

/** 从旧版分散 key 读取并合并为 v2 结构。只读，避免展示接口与写路径竞争。 */
async function readLegacy(env: Env, ids: string[]): Promise<StatsV2> {
  const global = await env.CATALOG_CACHE.get<{
    totalDownloads?: number;
    lastUpdated?: string;
  }>(LEGACY_GLOBAL_KEY, 'json');

  const pairs = await Promise.all(
    ids.map(async (id) => {
      const stats = await env.CATALOG_CACHE.get<SoftwareStats>(
        `${LEGACY_SOFTWARE_PREFIX}${id}`,
        'json',
      );
      return [id, stats] as const;
    }),
  );

  const software = Object.create(null) as Record<string, SoftwareStats>;
  for (const [id, stats] of pairs) {
    if (stats && typeof stats === 'object' && Number.isSafeInteger(stats.downloads) && stats.downloads > 0) {
      software[id] = {
        downloads: stats.downloads,
        lastDownloaded: typeof stats.lastDownloaded === 'string' ? stats.lastDownloaded : null,
      };
    }
  }

  return {
    totalDownloads:
      global && Number.isSafeInteger(global.totalDownloads) && global.totalDownloads! >= 0
        ? global.totalDownloads!
        : 0,
    lastUpdated: typeof global?.lastUpdated === 'string' ? global.lastUpdated : null,
    software,
  };
}

/** 验证并规范化有效 JSON 快照，隔离 KV 中的旧/手工损坏值。 */
function normalizeStats(value: unknown): StatsV2 | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Partial<StatsV2>;
  if (!candidate.software || typeof candidate.software !== 'object' || Array.isArray(candidate.software)) {
    return null;
  }

  const software = Object.create(null) as Record<string, SoftwareStats>;
  for (const [id, item] of Object.entries(candidate.software)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Partial<SoftwareStats>;
    if (!Number.isSafeInteger(record.downloads) || (record.downloads ?? -1) < 0) continue;
    if (record.downloads! === 0) continue;
    software[id] = {
      downloads: record.downloads!,
      lastDownloaded: typeof record.lastDownloaded === 'string' ? record.lastDownloaded : null,
    };
  }

  return {
    totalDownloads:
      Number.isSafeInteger(candidate.totalDownloads) && (candidate.totalDownloads ?? -1) >= 0
        ? candidate.totalDownloads!
        : 0,
    lastUpdated: typeof candidate.lastUpdated === 'string' ? candidate.lastUpdated : null,
    software,
  };
}

/** isolate 级读取缓存；DO writes invalidate local snapshots after successful commits. */
const statsMemory = new WeakMap<object, { at: number; revision: number; data: StatsV2 }>();
const statsRevisions = new WeakMap<object, number>();

function statsCacheKey(env: Env): object {
  const kv = env.CATALOG_CACHE as unknown;
  return (kv && typeof kv === 'object' ? kv : {}) as object;
}

function statsRevision(key: object): number {
  return statsRevisions.get(key) ?? 0;
}

function invalidateStatsCache(env: Env): void {
  const key = statsCacheKey(env);
  statsRevisions.set(key, statsRevision(key) + 1);
  statsMemory.delete(key);
}

function cacheStatsIfCurrent(env: Env, data: StatsV2, revision: number): void {
  const key = statsCacheKey(env);
  if (statsRevision(key) === revision) {
    statsMemory.set(key, { at: Date.now(), revision, data });
  }
}

/** 读取旧 KV 快照；供 legacy 展示和受保护迁移使用，不做隐式回写或缓存。 */
export async function getLegacyStatsSnapshotForMigration(env: Env): Promise<StatsV2> {
  const current = await env.CATALOG_CACHE.get<unknown>(STATS_KEY, 'json');
  const normalized = normalizeStats(current);
  if (normalized) return normalized;
  const ids = (catalogData as SoftwareEntry[]).map((software) => software.id);
  return readLegacy(env, ids);
}

async function getLegacyStatsForWrite(env: Env): Promise<StatsV2> {
  // 在租约内读取旧格式并直接合并本次计数，只执行一次最终 KV 写入。
  return getLegacyStatsSnapshotForMigration(env);
}

/** 读取当前统计：DO 激活后取原子快照，否则沿用旧 KV 快照。 */
export async function getStats(env: Env): Promise<StatsV2> {
  const key = statsCacheKey(env);
  const revision = statsRevision(key);
  const memo = statsMemory.get(key);
  if (memo && memo.revision === revision && Date.now() - memo.at < STATS_MEMORY_TTL_MS) {
    return memo.data;
  }

  const stored = await readActiveStats(env);
  const data = stored.phase === 'active'
    ? normalizeStats(stored.data) ?? EMPTY_STATS
    : await getLegacyStatsSnapshotForMigration(env);
  // 若本 isolate 有并发写在读取期间提交，不能在写后缓存这次旧快照。
  cacheStatsIfCurrent(env, data, revision);
  return data;
}

/** 供只读统计接口使用：存储故障时返回空展示快照，不让非关键统计拖垮页面。 */
export async function getStatsForDisplay(env: Env): Promise<StatsV2> {
  try {
    return await getStats(env);
  } catch (error) {
    console.warn(
      '[stats] snapshot unavailable; serving empty display statistics',
      error instanceof Error ? error.message : String(error),
    );
    return EMPTY_STATS;
  }
}

/**
 * 记录一次成功下载。
 * DO active/migrating 路径在 transactionSync 中原子更新；legacy KV 更新在 DO 写租约中执行。
 */
export async function recordDownload(env: Env, softwareId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_.-]{1,200}$/.test(softwareId)) {
    throw new AggregateStoreError(400, 'invalid_software_id');
  }
  const now = new Date().toISOString();

  // 状态检查与获取 KV 写租约之间可能遇到迁移开始；最多重新判断 3 次，不会重复记账。
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const state = await incrementActiveOrPendingStats(env, softwareId, now);
    if (state.phase === 'active' || state.phase === 'migrating') {
      invalidateStatsCache(env);
      return;
    }

    const lease = await acquireLegacyWrite(env);
    if (lease.phase === 'active' || lease.phase === 'migrating') continue;
    if (!lease.token) throw new AggregateStoreError(503, 'legacy_write_unavailable');

    try {
      const stats = await getLegacyStatsForWrite(env);
      const previous = stats.software[softwareId] ?? { downloads: 0, lastDownloaded: null };
      if (previous.downloads >= Number.MAX_SAFE_INTEGER || stats.totalDownloads >= Number.MAX_SAFE_INTEGER) {
        throw new AggregateStoreError(507, 'counter_limit_reached');
      }
      stats.software[softwareId] = { downloads: previous.downloads + 1, lastDownloaded: now };
      stats.totalDownloads += 1;
      stats.lastUpdated = now;
      await env.CATALOG_CACHE.put(STATS_KEY, JSON.stringify(stats), { expirationTtl: STATS_TTL });
      invalidateStatsCache(env);
      return;
    } finally {
      await releaseLegacyWrite(env, lease.token).catch((error) => {
        console.error(
          '[stats] legacy write committed but lease release failed; stale lease will be recovered safely',
          error instanceof Error ? error.message : String(error),
        );
      });
    }
  }

  throw new AggregateStoreError(503, 'storage_migration_in_progress');
}
