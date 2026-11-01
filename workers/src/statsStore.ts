/**
 * 下载统计存储（v2：单 key 聚合）
 *
 * 旧版实现每次下载写 2 个 KV key（stats:software:{id} + stats:global），
 * 免费版每日 1000 次 KV 写入配额只能支撑 500 次下载。
 * v2 将全部统计聚合到单 key `stats:v2`，每次下载仅 1 读 + 1 写，
 * 配额内可支撑的下载量翻倍，且 top 排行从 N 次读降为 1 次读。
 *
 * 首次读取时若 v2 key 不存在，自动从旧版 key 自愈迁移（一次性），
 * 保证线上已有计数不清零。
 *
 * 注意：KV 读改写非原子，并发下载可能丢失个别计数（旧实现同样存在），
 * 对展示型统计而言可接受。
 */
import type { Env, SoftwareEntry } from './types';
import catalogData from './data/catalog.json';

const STATS_KEY = 'stats:v2';
const LEGACY_GLOBAL_KEY = 'stats:global';
const LEGACY_SOFTWARE_PREFIX = 'stats:software:';
const STATS_TTL = 86400 * 30; // 30 天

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

/** 从旧版分散 key 读取并合并为 v2 结构 */
async function readLegacy(env: Env, ids: string[]): Promise<StatsV2> {
  const global = await env.CATALOG_CACHE.get<{
    totalDownloads?: number;
    lastUpdated?: string;
  }>(LEGACY_GLOBAL_KEY, 'json');

  const pairs = await Promise.all(
    ids.map(async (id) => {
      const s = await env.CATALOG_CACHE.get<SoftwareStats>(
        `${LEGACY_SOFTWARE_PREFIX}${id}`,
        'json',
      );
      return [id, s] as const;
    }),
  );

  const software: Record<string, SoftwareStats> = {};
  for (const [id, s] of pairs) {
    if (s && typeof s === 'object' && Number.isSafeInteger(s.downloads) && s.downloads > 0) {
      software[id] = {
        downloads: s.downloads,
        lastDownloaded: typeof s.lastDownloaded === 'string' ? s.lastDownloaded : null,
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

/** 验证并规范化有效 JSON 快照，避免 KV 中的旧/手工数据违背 StatsV2 契约。 */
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

/**
 * 统计快照的 isolate 级内存缓存（按 KV 绑定对象分键，避免 env 重建导致失效）。
 *
 * /api/stats 与首页统计栏会重复读取同一份聚合快照，缓存 30 秒可省掉重复的
 * KV 读取与 JSON 反序列化；写入路径更新缓存，保证计数不会滞后。
 */
const STATS_MEMORY_TTL_MS = 30_000;
const statsMemory = new WeakMap<object, { at: number; data: StatsV2 }>();

function statsCacheKey(env: Env): object {
  const kv = env.CATALOG_CACHE as unknown;
  return (kv && typeof kv === 'object' ? kv : {}) as object;
}

/**
 * 读取聚合统计。
 * v2 key 缺失时从旧版 key 迁移并回写（best-effort），保证计数连续。
 */
export async function getStats(env: Env): Promise<StatsV2> {
  const cacheKey = statsCacheKey(env);
  const memo = statsMemory.get(cacheKey);
  if (memo && Date.now() - memo.at < STATS_MEMORY_TTL_MS) {
    return memo.data;
  }

  const current = await env.CATALOG_CACHE.get<StatsV2>(STATS_KEY, 'json');
  const normalized = normalizeStats(current);
  if (normalized) {
    statsMemory.set(cacheKey, { at: Date.now(), data: normalized });
    return normalized;
  }

  const ids = (catalogData as SoftwareEntry[]).map((s) => s.id);
  const migrated = await readLegacy(env, ids);
  try {
    await env.CATALOG_CACHE.put(STATS_KEY, JSON.stringify(migrated), {
      expirationTtl: STATS_TTL,
    });
  } catch {
    // 回写失败不影响本次读取，下次读取会再次尝试迁移
  }
  statsMemory.set(cacheKey, { at: Date.now(), data: migrated });
  return migrated;
}

/** 供只读统计接口使用：KV 故障时返回空展示快照，不让非关键统计拖垮页面。 */
export async function getStatsForDisplay(env: Env): Promise<StatsV2> {
  try {
    return await getStats(env);
  } catch (error) {
    console.warn(
      '[stats] snapshot unavailable; serving empty display statistics',
      error instanceof Error ? error.message : String(error),
    );
    return { totalDownloads: 0, lastUpdated: null, software: {} };
  }
}

/**
 * 记录一次下载（单 key 读改写）。
 * 新软件 id 自动加入 software map，uniqueSoftware 语义（去重计数）由此自然保持。
 */
export async function recordDownload(env: Env, softwareId: string): Promise<void> {
  const stats = await getStats(env);
  const now = new Date().toISOString();
  const prev = stats.software[softwareId] ?? { downloads: 0, lastDownloaded: null };

  stats.software[softwareId] = { downloads: prev.downloads + 1, lastDownloaded: now };
  stats.totalDownloads = (stats.totalDownloads ?? 0) + 1;
  stats.lastUpdated = now;

  try {
    await env.CATALOG_CACHE.put(STATS_KEY, JSON.stringify(stats), {
      expirationTtl: STATS_TTL,
    });
    // 写回成功后同步更新内存缓存：下载后立刻回到首页也能看到最新计数，
    // 且不会因为缓存未失效而长时间展示旧值。
    statsMemory.set(statsCacheKey(env), { at: Date.now(), data: stats });
  } catch (error) {
    // 写入失败时不缓存本次结果，避免把未落盘的计数对外展示 30 秒。
    statsMemory.delete(statsCacheKey(env));
    throw error;
  }
}
