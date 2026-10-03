import { Hono } from 'hono';
import type { Env } from '../types';
import localCatalog from '../data/catalog.json';
import { syncAll, syncSingle, getSyncedCatalog } from '../sync';
import { submitChangedSoftware } from '../indexnow';
import type { SoftwareEntry } from '../types';

/**
 * 同步路由
 *
 * 挂载于 `/api/sync`：
 * - GET  /              获取同步状态（不触发同步）
 * - POST /              触发全量同步（需要 SYNC_TOKEN 鉴权）
 * - POST /:id           触发单个软件同步（需要 SYNC_TOKEN 鉴权）
 *
 * 鉴权：请求头 Authorization: Bearer <SYNC_TOKEN>
 * Cron 触发器无需鉴权（通过 scheduled 事件直接调用 syncAll）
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
  if (c.req.method === 'GET' && c.req.path === '/api/sync') {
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
  const synced = await getSyncedCatalog(c.env, local);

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

  return c.json({
    total: items.length,
    synced: syncedCount,
    autoSyncable: autoCount,
    items,
  });
});

/**
 * POST /api/sync
 *
 * 触发全量同步。并发度 5，预计 30-60 秒完成。
 * Cloudflare Workers CPU 时间限制 30s（免费）/50s（付费），超时风险已通过分批并发控制。
 */
sync.post('/', async (c) => {
  const local = localCatalog as SoftwareEntry[];
  const { result, catalog } = await syncAll(local, c.env);
  // 版本有变化的软件页面主动提交给搜索引擎（IndexNow + 百度），加速收录
  const indexnowUrls = await submitChangedSoftware(result.results, c.env);

  return c.json({
    message: 'Sync completed',
    ...result,
    catalogVersion: catalog.length,
    indexnowUrls,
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

  // 版本有变化时把该详情页提交给搜索引擎（IndexNow + 百度）
  const indexnowUrls = await submitChangedSoftware([outcome.result], c.env);

  return c.json({
    message: 'Sync completed',
    result: outcome.result,
    indexnowUrls,
  });
});

export default sync;
