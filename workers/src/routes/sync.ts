import { Hono } from 'hono';
import type { Env } from '../types';
import localCatalog from '../data/catalog.json';
import { syncAll, syncBatch, syncSingle, getSyncedCatalog, getSyncState, derivePersistentFailures, DEFAULT_SYNC_BATCH, MAX_SYNC_BATCH } from '../sync';
import { submitChangedSoftware, submitNewCatalogEntries } from '../indexnow';
import { recordUpdateStream } from '../updateStream';
import type { SoftwareEntry } from '../types';
import { createWeakEtag, matchesEtag } from '../httpCache';

/**
 * 同步路由
 *
 * 挂载于 `/api/sync`：
 * - GET  /              获取同步状态（不触发同步）
 * - POST /              触发全量同步（需要 SYNC_TOKEN 鉴权）
 * - POST /?batch=<n>    分批同步一批并推进游标（需要 SYNC_TOKEN 鉴权）
 * - POST /:id           触发单个软件同步（需要 SYNC_TOKEN 鉴权）
 *
 * 鉴权：请求头 Authorization: Bearer <SYNC_TOKEN>
 * Cron 触发器无需鉴权（通过 scheduled 事件直接调用 syncBatch）
 */
const sync = new Hono<{ Bindings: Env }>();

/**
 * 常量时间字符串比较，防止时序侧信道攻击。
 * 长度不同时仍遍历完较长的一方，避免通过长度差异泄露信息。
 */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    // 仍执行比较以平衡时间消耗，但长度不同必然不相等
    const max = Math.max(a.length, b.length);
    let diff = 1;
    for (let i = 0; i < max; i++) {
      const ca = i < a.length ? a.charCodeAt(i) : 0;
      const cb = i < b.length ? b.charCodeAt(i) : 0;
      diff |= ca ^ cb;
    }
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** 鉴权中间件：校验 Bearer token（常量时间比较防时序攻击） */
sync.use('*', async (c, next) => {
  // GET / 不需要鉴权（只读状态）
  if (c.req.method === 'GET' && c.req.path.startsWith('/api/sync')) {
    return next();
  }
  // 未配置 SYNC_TOKEN 时拒绝所有写请求，避免无鉴权状态
  if (!c.env.SYNC_TOKEN) {
    return c.json({ error: 'server_misconfigured', message: 'SYNC_TOKEN not configured' }, 503);
  }
  const auth = c.req.header('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || !constantTimeEqual(token, c.env.SYNC_TOKEN)) {
    return c.json({ error: 'unauthorized', message: 'Invalid or missing sync token' }, 401);
  }
  return next();
});

/**
 * GET /api/sync
 *
 * 返回当前同步状态：各软件的最后同步时间与版本号。
 */
sync.get('/', async (c) => {
  const local = localCatalog as SoftwareEntry[];
  // 目录快照与同步状态互不依赖，并行读取以缩短响应时间
  const [synced, state] = await Promise.all([
    getSyncedCatalog(c.env, local),
    getSyncState(c.env),
  ]);

  const items = synced.map((e) => ({
    id: e.id,
    name: e.name,
    version: e.version,
    lastSyncedAt: e.lastSyncedAt ?? null,
    syncType: e.versionSync?.type ?? 'static',
    platforms: Object.keys(e.platformUrls ?? {}),
  }));

  const syncedCount = items.filter((i) => i.lastSyncedAt).length;
  const autoCount = items.filter((i) => i.syncType !== 'static').length;
  // 分批同步进度 / 健康度 / 失败 / 重试：一次读取完整状态（DO 内原子返回）
  const cursor = state.cursor;
  // 同步健康度：最近一批结果与整轮完成时间；stale 表示定时同步可能已停滞
  const health = state.health;
  const STALE_MS = 35 * 60 * 1000; // cron 每 15 分钟一次，超过 ~35 分钟未跑视为停滞
  const stale =
    !health?.lastBatchAt || Date.now() - new Date(health.lastBatchAt).getTime() > STALE_MS;
  // 持续失效条目从连续失败记录实时派生（手动单条修复后立即反映）
  const persistentFailures = derivePersistentFailures(state.failures);
  const retryQueue = state.retries;
  const retries = Object.entries(retryQueue)
    .map(([id, retry]) => ({
      id,
      name: items.find((item) => item.id === id)?.name ?? id,
      attempt: retry.attempt,
      nextRetryAt: retry.nextRetryAt,
      lastError: retry.lastError,
    }))
    .sort((a, b) => Date.parse(a.nextRetryAt) - Date.parse(b.nextRetryAt));

  const etag = createWeakEtag([cursor, health?.lastBatchAt ?? null, syncedCount, persistentFailures, retries]);
  c.header('ETag', etag);
  // 公开展示型数据：60s 边缘缓存 + ETag 协商，状态页高频刷新不再逐次唤醒 Worker
  c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  if (matchesEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);

  return c.json({
    total: items.length,
    synced: syncedCount,
    autoSyncable: autoCount,
    batchSize: DEFAULT_SYNC_BATCH,
    cursor,
    pending: Math.max(0, autoCount - syncedCount),
    health,
    persistentFailures,
    retries,
    stale,
    items,
  });
});

/** GET /:id：查询单个软件的同步/重试状态，不触发上游请求。 */
sync.get('/:id', async (c) => {
  const id = c.req.param('id');
  const local = localCatalog as SoftwareEntry[];
  const item = local.find((entry) => entry.id === id);
  if (!item) return c.json({ error: 'not_found', message: `Software not found: ${id}` }, 404);

  const state = await getSyncState(c.env);
  const payload = {
    id: item.id,
    name: item.name,
    syncType: item.versionSync?.type ?? 'static',
    retry: state.retries[id] ?? null,
    persistentFailure: state.failures[id] ?? null,
  };
  const etag = createWeakEtag([payload]);
  c.header('ETag', etag);
  if (matchesEtag(c.req.header('If-None-Match'), etag)) return c.body(null, 304);
  return c.json(payload);
});

/**
 * POST /api/sync
 *
 * 默认触发全量同步。以固定并发度 5 的工作池推进；版本未变化时跳过链接探测，显著缩短耗时。
 * 注意：全量同步会在单次调用内发起上百个子请求，可能超过 Cloudflare 单次调用上限
 * （这正是定时任务改为分批同步的原因）。因此当前当可自动同步条目数超过 MAX_SYNC_BATCH 时
 * 直接拒绝全量同步，强制调用方改用分批模式。
 *
 * 携带 `?batch=<n>` 时改为「分批模式」：只同步游标处的一批（默认每批
 * DEFAULT_SYNC_BATCH 条，最多 MAX_SYNC_BATCH 条），并推进游标返回下一批位置。
 * 可在低配额下手动多次调用逐步推进（与定时任务共用同一游标）。
 */
sync.post('/', async (c) => {
  const local = localCatalog as SoftwareEntry[];

  // 分批模式：?batch 存在即启用；值为批大小（非数字或 <=0 时用默认批大小，并裁剪到安全上限）
  const batchParam = c.req.query('batch');
  if (batchParam !== undefined) {
    const requested = Number(batchParam);
    const size = Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), MAX_SYNC_BATCH)
      : DEFAULT_SYNC_BATCH;
    const page = await syncBatch(local, c.env, size);
    const indexnowUrls = page.committed
      ? await submitChangedSoftware(page.result.results, c.env)
      : 0;
    if (page.committed) await recordUpdateStream(page.result.results, local, c.env);
    // 新收录条目（含本次部署新增）主动播种，避免只能等爬虫自然发现
    const indexnowNewEntries = await submitNewCatalogEntries(
      local.filter((entry) => !entry.hidden).map((entry) => entry.id),
      c.env,
    );
    return c.json({
      message: 'Sync batch completed',
      ...page.result,
      batchSize: size,
      cursor: page.cursor,
      total: page.total,
      cycleCompleted: page.cycleCompleted,
      committed: page.committed,
      indexnowUrls,
      indexnowNewEntries,
    });
  }

  // 全量同步兜底：条目数超过单次调用的安全上限时拒绝，引导改用分批模式，
  // 避免一次调用发出上百个子请求、撞 Cloudflare 上限导致后半段条目全部失败。
  const autoCount = local.filter((e) => e.versionSync && e.versionSync.type !== 'static').length;
  if (autoCount > MAX_SYNC_BATCH) {
    return c.json({
      error: 'full_sync_unsafe',
      message: `Full sync would issue too many subrequests for ${autoCount} entries (safe limit ${MAX_SYNC_BATCH}). Use POST /api/sync?batch=<n> to sync incrementally.`,
      autoSyncable: autoCount,
      maxSyncBatch: MAX_SYNC_BATCH,
    }, 400);
  }

  const { result, catalog, committed } = await syncAll(local, c.env);
  if (committed) await recordUpdateStream(result.results, local, c.env);
  // 版本有变化的软件页面主动提交给搜索引擎（IndexNow + 百度），加速收录
  const indexnowUrls = committed ? await submitChangedSoftware(result.results, c.env) : 0;
  const indexnowNewEntries = await submitNewCatalogEntries(
    local.filter((entry) => !entry.hidden && !entry.family).map((entry) => entry.id),
    c.env,
  );

  return c.json({
    message: 'Sync completed',
    ...result,
    catalogVersion: catalog.length,
    committed,
    indexnowUrls,
    indexnowNewEntries,
  });
});

/**
 * POST /api/sync/:id
 *
 * 触发单个软件同步。
 */
sync.post('/:id', async (c) => {
  const id = c.req.param('id');
  const local = localCatalog as SoftwareEntry[];
  const outcome = await syncSingle(id, local, c.env);

  if (!outcome) {
    return c.json({ error: 'not_found', message: `Software not found: ${id}` }, 404);
  }

  // 版本有变化且目录/状态已提交时，把该详情页提交给搜索引擎（IndexNow + 百度）
  const indexnowUrls = outcome.committed
    ? await submitChangedSoftware([outcome.result], c.env)
    : 0;

  return c.json({
    message: 'Sync completed',
    result: outcome.result,
    committed: outcome.committed,
    indexnowUrls,
  });
});

export default sync;
