import { Hono } from 'hono';
import type { Env } from '../types';
import localCatalog from '../data/catalog.json';
import { syncAll, syncSingle, getSyncedCatalog } from '../sync';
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

/** 鉴权中间件：校验 Bearer token */
sync.use('*', async (c, next) => {
  // GET / 不需要鉴权（只读状态）
  if (c.req.method === 'GET' && c.req.path === '/api/sync') {
    return next();
  }
  const auth = c.req.header('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token || token !== c.env.SYNC_TOKEN) {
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

  return c.json({
    message: 'Sync completed',
    ...result,
    catalogVersion: catalog.length,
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

  return c.json({
    message: 'Sync completed',
    result: outcome.result,
  });
});

export default sync;
